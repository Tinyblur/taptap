// 将 JPEG 帧序列编码为 H.264 MP4（AVFoundation）。
// 用法：swift encode-demo.swift <framesDir> <out.mp4> <fps> <width> <height>
import Foundation
import AVFoundation
import CoreMedia
import CoreVideo
import AppKit

let args = CommandLine.arguments
guard args.count >= 6 else { fputs("usage: encode-demo.swift <framesDir> <out.mp4> <fps> <width> <height>\n", stderr); exit(2) }
let dir = args[1]
let outPath = args[2]
let fps = Int32(args[3]) ?? 30
let width = Int(args[4]) ?? 1280
let height = Int(args[5]) ?? 720
let fm = FileManager.default
let files = (try! fm.contentsOfDirectory(atPath: dir)).filter { $0.hasSuffix(".jpg") }.sorted()
guard !files.isEmpty else { fputs("no frames\n", stderr); exit(1) }
try? fm.removeItem(atPath: outPath)
let outURL = URL(fileURLWithPath: outPath)
let writer = try! AVAssetWriter(outputURL: outURL, fileType: .mp4)
let settings: [String: Any] = [
    AVVideoCodecKey: AVVideoCodecType.h264,
    AVVideoWidthKey: width,
    AVVideoHeightKey: height,
    AVVideoCompressionPropertiesKey: [
        AVVideoAverageBitRateKey: 3_200_000,
        AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
        AVVideoMaxKeyFrameIntervalKey: Int(fps) * 2
    ]
]
let input = AVAssetWriterInput(mediaType: .video, outputSettings: settings)
input.expectsMediaDataInRealTime = false
let attrs: [String: Any] = [
    kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
    kCVPixelBufferWidthKey as String: width,
    kCVPixelBufferHeightKey as String: height,
    kCVPixelBufferCGImageCompatibilityKey as String: true,
    kCVPixelBufferCGBitmapContextCompatibilityKey as String: true
]
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: attrs)
writer.add(input)
guard writer.startWriting() else { fputs("startWriting failed: \(String(describing: writer.error))\n", stderr); exit(1) }
writer.startSession(atSourceTime: .zero)
let colorSpace = CGColorSpaceCreateDeviceRGB()
var idx: Int64 = 0
for f in files {
    let path = (dir as NSString).appendingPathComponent(f)
    guard let img = NSImage(contentsOfFile: path), let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else { fputs("bad frame \(f)\n", stderr); exit(1) }
    while !input.isReadyForMoreMediaData { Thread.sleep(forTimeInterval: 0.002) }
    guard let pool = adaptor.pixelBufferPool else { fputs("no pixel buffer pool\n", stderr); exit(1) }
    var pbOut: CVPixelBuffer?
    let st = CVPixelBufferPoolCreatePixelBuffer(kCFAllocatorDefault, pool, &pbOut)
    guard st == kCVReturnSuccess, let pb = pbOut else { fputs("pixel buffer failed \(st)\n", stderr); exit(1) }
    CVPixelBufferLockBaseAddress(pb, [])
    if let ctx = CGContext(data: CVPixelBufferGetBaseAddress(pb), width: width, height: height, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(pb), space: colorSpace, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) {
        ctx.interpolationQuality = .high
        // letterbox fit (should already be exact 16:9)
        let iw = CGFloat(cg.width), ih = CGFloat(cg.height)
        let scale = min(CGFloat(width) / iw, CGFloat(height) / ih)
        let dw = iw * scale, dh = ih * scale
        ctx.setFillColor(CGColor(red: 0, green: 0, blue: 0, alpha: 1))
        ctx.fill(CGRect(x: 0, y: 0, width: width, height: height))
        ctx.draw(cg, in: CGRect(x: (CGFloat(width) - dw) / 2, y: (CGFloat(height) - dh) / 2, width: dw, height: dh))
    }
    CVPixelBufferUnlockBaseAddress(pb, [])
    let time = CMTime(value: idx, timescale: fps)
    if !adaptor.append(pb, withPresentationTime: time) { fputs("append failed at \(idx): \(String(describing: writer.error))\n", stderr); exit(1) }
    idx += 1
}
input.markAsFinished()
let sem = DispatchSemaphore(value: 0)
writer.finishWriting { sem.signal() }
sem.wait()
if writer.status != .completed { fputs("finish failed: \(String(describing: writer.error))\n", stderr); exit(1) }
print("wrote \(idx) frames @\(fps)fps")
