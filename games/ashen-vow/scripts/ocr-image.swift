// OCR helper for store asset self-check (macOS Vision).
// Usage: swift scripts/ocr-image.swift <image> [<image>...]
// Output: JSON array of {path,text,confidence,lang}
import Foundation
import Vision
import AppKit

var out: [[String: Any]] = []
for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        out.append(["path": path, "error": "cannot_read"])
        continue
    }
    for lang in [["zh-Hans"], ["en-US"]] {
        let req = VNRecognizeTextRequest()
        req.recognitionLanguages = lang
        req.recognitionLevel = .accurate
        req.usesLanguageCorrection = false
        req.minimumTextHeight = 0.008
        let handler = VNImageRequestHandler(cgImage: cg, options: [:])
        try? handler.perform([req])
        for obs in (req.results ?? []) {
            if let c = obs.topCandidates(1).first {
                let bb = obs.boundingBox
                out.append([
                    "path": path,
                    "text": c.string,
                    "confidence": Double(c.confidence),
                    "lang": lang.joined(separator: ","),
                    "x": Double(bb.origin.x),
                    "y": Double(bb.origin.y),
                    "w": Double(bb.size.width),
                    "h": Double(bb.size.height)
                ])
            }
        }
    }
}
let data = try JSONSerialization.data(withJSONObject: out, options: [])
print(String(data: data, encoding: .utf8)!)
