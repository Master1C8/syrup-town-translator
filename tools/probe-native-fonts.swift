import CoreText
import CryptoKit
import Foundation

struct Role {
    let name: String
    let file: String
    let postScriptName: String
    let size: CGFloat
    let width: Double
}

enum ProbeError: Error {
    case arguments, localeCoverage, wrongFace(String), emptyLine(String)
}

let arguments = CommandLine.arguments
guard arguments.count == 4 else { throw ProbeError.arguments }
let fonts = URL(fileURLWithPath: arguments[1], isDirectory: true)
let sampleBytes = try Data(contentsOf: URL(fileURLWithPath: arguments[2]))
let samples = try JSONDecoder().decode([String: String].self, from: sampleBytes)
let siteSource = try String(contentsOfFile: arguments[3], encoding: .utf8)
guard let localeStart = siteSource.range(of: "export const SITE_LOCALE_CODES = ["),
      let localeEnd = siteSource.range(of: "] as const;", range: localeStart.upperBound..<siteSource.endIndex) else {
    throw ProbeError.localeCoverage
}
let list = String(siteSource[localeStart.upperBound..<localeEnd.lowerBound])
let localeTokens = list.matches(of: #/"([a-zA-Z0-9-]+)"/#).map { String($0.output.1) }
guard localeTokens.count == Set(localeTokens).count, Set(localeTokens).subtracting(["en"]) == Set(samples.keys) else {
    throw ProbeError.localeCoverage
}

let roles = [
    Role(name: "dialogue", file: "railway.otf", postScriptName: "Railway", size: 18, width: 280),
    Role(name: "narration", file: "handmade.otf", postScriptName: "HandmadeRegular", size: 18, width: 280),
    Role(name: "menu-title", file: "playtime.ttf", postScriptName: "PlaytimeWithHotToddies", size: 22, width: 220),
    Role(name: "card-heading", file: "norwester.otf", postScriptName: "Norwester-Regular", size: 13, width: 100),
    Role(name: "card-body", file: "railway.otf", postScriptName: "Railway", size: 12, width: 130)
]
let rtl: Set = ["ar", "fa", "he"]
let languageAttribute = NSAttributedString.Key(kCTLanguageAttributeName as String)
let fontAttribute = NSAttributedString.Key(kCTFontAttributeName as String)
let paragraphAttribute = NSAttributedString.Key(kCTParagraphStyleAttributeName as String)
let suffix = " · Abc 123 / 45"
var observedFontFiles = [String: String]()

func digest(_ bytes: Data) -> String {
    SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
}

func metrics(_ font: CTFont) -> [String: Double] {
    [
        "ascent": CTFontGetAscent(font), "descent": CTFontGetDescent(font),
        "leading": CTFontGetLeading(font)
    ]
}

func evidence(for line: CTLine, text: NSString) -> [[String: Any]] {
    let runs = CTLineGetGlyphRuns(line) as! [CTRun]
    return runs.map { run in
        let attributes = CTRunGetAttributes(run) as NSDictionary
        let font = attributes[kCTFontAttributeName] as! CTFont
        let range = CTRunGetStringRange(run)
        let url = CTFontCopyAttribute(font, kCTFontURLAttribute) as? URL
        let file = url?.path ?? ""
        if let url, observedFontFiles[file] == nil, let data = try? Data(contentsOf: url, options: .mappedIfSafe) {
            observedFontFiles[file] = digest(data)
        }
        var glyphs = [CGGlyph](repeating: 0, count: CTRunGetGlyphCount(run))
        var positions = [CGPoint](repeating: .zero, count: glyphs.count)
        var indices = [CFIndex](repeating: 0, count: glyphs.count)
        let all = CFRange(location: 0, length: 0)
        if !glyphs.isEmpty {
            glyphs.withUnsafeMutableBufferPointer { CTRunGetGlyphs(run, all, $0.baseAddress!) }
            positions.withUnsafeMutableBufferPointer { CTRunGetPositions(run, all, $0.baseAddress!) }
            indices.withUnsafeMutableBufferPointer { CTRunGetStringIndices(run, all, $0.baseAddress!) }
        }
        return [
            "face": CTFontCopyPostScriptName(font) as String,
            "fontFile": file,
            "metrics": metrics(font),
            "rtl": CTRunGetStatus(run).contains(.rightToLeft),
            "utf16Start": range.location, "utf16Length": range.length,
            "text": text.substring(with: NSRange(location: range.location, length: range.length)),
            "glyphs": glyphs, "glyphPositionsPt": positions.map { [$0.x, $0.y] }, "glyphUtf16Indices": indices,
            "missingGlyphs": glyphs.filter { $0 == 0 }.count
        ]
    }
}

var results = [[String: Any]]()
for role in roles {
    let url = fonts.appendingPathComponent(role.file)
    let bytes = try Data(contentsOf: url)
    guard let descriptors = CTFontManagerCreateFontDescriptorsFromURL(url as CFURL) as? [CTFontDescriptor],
          let descriptor = descriptors.first(where: {
              CTFontDescriptorCopyAttribute($0, kCTFontNameAttribute) as? String == role.postScriptName
          }) else { throw ProbeError.wrongFace(role.file) }
    let font = CTFontCreateWithFontDescriptor(descriptor, role.size, nil)
    guard CTFontCopyPostScriptName(font) as String == role.postScriptName else { throw ProbeError.wrongFace(role.file) }
    for locale in localeTokens where locale != "en" {
        let sample = samples[locale]! + suffix
        let text = sample as NSString
        var direction = rtl.contains(locale) ? CTWritingDirection.rightToLeft : CTWritingDirection.leftToRight
        let paragraph = withUnsafePointer(to: &direction) {
            var setting = CTParagraphStyleSetting(spec: .baseWritingDirection, valueSize: MemoryLayout<CTWritingDirection>.size, value: $0)
            return CTParagraphStyleCreate(&setting, 1)
        }
        let attr = NSAttributedString(string: sample, attributes: [
            fontAttribute: font, languageAttribute: locale, paragraphAttribute: paragraph
        ])
        let line = CTLineCreateWithAttributedString(attr)
        let nativeRuns = evidence(for: line, text: text)
        let typesetter = CTTypesetterCreateWithAttributedString(attr)
        var boundaries: Set<Int> = [0]
        var utf16Offset = 0
        for cluster in sample {
            utf16Offset += String(cluster).utf16.count
            boundaries.insert(utf16Offset)
        }
        var lengths = [Int]()
        var widths = [Double]()
        var splitGraphemes = [Int]()
        var start = 0
        while start < text.length {
            let length = CTTypesetterSuggestLineBreak(typesetter, start, role.width)
            guard length > 0 else { throw ProbeError.emptyLine(locale) }
            let wrapped = CTTypesetterCreateLine(typesetter, CFRange(location: start, length: length))
            widths.append(CTLineGetTypographicBounds(wrapped, nil, nil, nil) - CTLineGetTrailingWhitespaceWidth(wrapped))
            lengths.append(length)
            start += length
            if !boundaries.contains(start) { splitGraphemes.append(start) }
        }
        results.append([
            "locale": locale, "role": role.name, "fontFile": role.file, "fontSha256": digest(bytes),
            "fontFace": role.postScriptName, "fontSizePt": role.size, "probeWidthPt": role.width,
            "unwrappedWidthPt": CTLineGetTypographicBounds(line, nil, nil, nil),
            "runs": nativeRuns, "wrappedUtf16Lengths": lengths, "wrappedWidthsPt": widths, "splitGraphemes": splitGraphemes
        ])
    }
}

let report: [String: Any] = [
    "renderer": "CoreText", "os": ProcessInfo.processInfo.operatingSystemVersionString,
    "sampleSha256": digest(sampleBytes), "catalogSha256": digest(Data(siteSource.utf8)),
    "fontFilesSha256": observedFontFiles, "rows": results
]
let output = try JSONSerialization.data(withJSONObject: report, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
FileHandle.standardOutput.write(output)
FileHandle.standardOutput.write(Data([10]))
