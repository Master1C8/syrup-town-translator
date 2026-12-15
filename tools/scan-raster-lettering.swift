import CryptoKit
import Foundation
import ImageIO
import Vision

struct Raster: Decodable {
    let path: String
    let sha256: String
    let reviewRepresentative: String
    let frames: Int?
    let decodeError: String?
}

struct Inventory: Decodable {
    let archiveSha256: String
    let entries: [Raster]
}

enum ScanError: Error {
    case arguments, wrongArchive, noMatches, invalidPath(String), changedBytes(String)
}

func sha(_ bytes: Data) -> String {
    SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
}

func emit(_ row: [String: Any]) throws {
    let data = try JSONSerialization.data(withJSONObject: row, options: [.sortedKeys, .withoutEscapingSlashes])
    FileHandle.standardOutput.write(data)
    FileHandle.standardOutput.write(Data([10]))
}

let args = CommandLine.arguments
guard (3...4).contains(args.count) else { throw ScanError.arguments }
let manifest = try Data(contentsOf: URL(fileURLWithPath: args[1]))
let inventory = try JSONDecoder().decode(Inventory.self, from: manifest)
guard inventory.archiveSha256 == "1dff491f14cd13dde9807927e169302c1f46f518e3a3fe6b5944316f4b2e2bc8" else {
    throw ScanError.wrongArchive
}
let root = URL(fileURLWithPath: args[2], isDirectory: true).resolvingSymlinksInPath()
let selection = args.count == 4 ? args[3] : ""
let components = selection.split(separator: "/")
let shard: (index: Int, count: Int)?
if selection.hasPrefix("shard:") {
    guard components.count == 2, let index = Int(components[0].dropFirst("shard:".count)),
          let count = Int(components[1]), count > 0, (0..<count).contains(index) else {
        throw ScanError.arguments
    }
    shard = (index, count)
} else {
    shard = nil
}
let prefix = shard == nil ? selection : ""
let selected = inventory.entries.filter { $0.path.hasPrefix(prefix) }
var representatives = Set<String>()
let unique = selected.filter { representatives.insert($0.sha256).inserted }
let batch = shard.map { part in
    unique.enumerated().compactMap { $0.offset % part.count == part.index ? $0.element : nil }
} ?? unique
guard !batch.isEmpty else { throw ScanError.noMatches }
let request = VNRecognizeTextRequest()
request.revision = VNRecognizeTextRequestRevision3
request.recognitionLevel = .fast
request.recognitionLanguages = ["en-US"]
request.usesLanguageCorrection = false
request.minimumTextHeight = 0.006
try emit([
    "kind": "scan", "archiveSha256": inventory.archiveSha256, "rasterManifestSha256": sha(manifest),
    "prefix": prefix, "selectedPaths": selected.count, "uniqueBytes": batch.count,
    "shardIndex": shard?.index ?? 0, "shardCount": shard?.count ?? 1,
    "renderer": "Apple Vision", "os": ProcessInfo.processInfo.operatingSystemVersionString,
    "revision": request.revision, "recognitionLevel": "fast", "recognitionLanguages": request.recognitionLanguages,
    "minimumTextHeight": request.minimumTextHeight, "coordinateOrigin": "bottom-left"
])

for (index, file) in batch.enumerated() {
    let relative = file.path.split(separator: "/", omittingEmptySubsequences: false)
    guard relative.first == "images-webp", relative.allSatisfy({ !$0.isEmpty && $0 != "." && $0 != ".." }) else {
        throw ScanError.invalidPath(file.path)
    }
    let url = root.appendingPathComponent(file.path)
    guard url.resolvingSymlinksInPath().path.hasPrefix(root.path + "/") else {
        throw ScanError.invalidPath(file.path)
    }
    let bytes = try Data(contentsOf: url)
    guard sha(bytes) == file.sha256 else { throw ScanError.changedBytes(file.path) }
    var row: [String: Any] = ["kind": "raster", "path": file.path,
                              "reviewRepresentative": file.reviewRepresentative, "sha256": file.sha256]
    if let error = file.decodeError {
        row["state"] = "manifest-decode-error"
        row["error"] = error
    } else if file.frames != 1 {
        row["state"] = "multi-frame-review"
    } else if let image = CGImageSourceCreateWithData(bytes as CFData, nil),
              let pixels = CGImageSourceCreateImageAtIndex(image, 0, nil) {
        let properties = CGImageSourceCopyPropertiesAtIndex(image, 0, nil) as? [CFString: Any]
        let orientationValue = properties?[kCGImagePropertyOrientation] as? UInt32 ?? 1
        let orientation = CGImagePropertyOrientation(rawValue: orientationValue) ?? .up
        do {
            try VNImageRequestHandler(cgImage: pixels, orientation: orientation).perform([request])
            let candidates: [[String: Any]] = (request.results ?? []).compactMap { observation in
                guard let candidate = observation.topCandidates(1).first else { return nil }
                let rect = observation.boundingBox
                return [
                    "text": candidate.string, "confidence": candidate.confidence,
                    "bounds": [rect.minX, rect.minY, rect.width, rect.height]
                ]
            }
            row["state"] = candidates.isEmpty ? "no-candidates" : "candidates"
            row["candidates"] = candidates
        } catch {
            row["state"] = "recognition-error"
            let error = error as NSError
            row["error"] = "\(error.domain):\(error.code)"
        }
    } else {
        row["state"] = "imageio-decode-error"
    }
    try emit(row)
    if (index + 1) % 250 == 0 {
        FileHandle.standardError.write(Data("Scanned \(index + 1)/\(batch.count)\n".utf8))
    }
}
try emit(["kind": "end", "uniqueBytes": batch.count])
