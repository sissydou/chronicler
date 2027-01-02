import SwiftUI
import UIKit

@MainActor
final class ImageCache {
    static let shared = ImageCache()
    private let cache = NSCache<NSString, UIImage>()

    func image(for key: String) -> UIImage? {
        cache.object(forKey: key as NSString)
    }

    func set(_ image: UIImage, for key: String) {
        cache.setObject(image, forKey: key as NSString)
    }
}

struct AuthenticatedImage: View {
    let urlString: String?
    let client: APIClient?
    var fallbackLetter: String = "?"

    @State private var uiImage: UIImage?

    var body: some View {
        Group {
            if let uiImage {
                Image(uiImage: uiImage)
                    .resizable()
                    .scaledToFill()
            } else {
                ZStack {
                    Color.secondary.opacity(0.18)
                    Text(String(fallbackLetter.prefix(1)).uppercased())
                        .font(.headline)
                        .foregroundStyle(.secondary)
                }
            }
        }
        .task(id: urlString) {
            await load()
        }
    }

    private func load() async {
        guard let urlString, !urlString.isEmpty else { return }
        if let cached = ImageCache.shared.image(for: urlString) {
            self.uiImage = cached
            return
        }
        if urlString.hasPrefix("data:image/"),
           let comma = urlString.firstIndex(of: ",") {
            let b64 = String(urlString[urlString.index(after: comma)...])
            if let data = Data(base64Encoded: b64), let img = UIImage(data: data) {
                ImageCache.shared.set(img, for: urlString)
                self.uiImage = img
            }
            return
        }
        guard let client else { return }
        if let data = try? await client.fetchBinary(pathOrURL: urlString),
           let img = UIImage(data: data) {
            ImageCache.shared.set(img, for: urlString)
            self.uiImage = img
        }
    }
}

enum Haptics {
    @MainActor
    static func light() {
        UIImpactFeedbackGenerator(style: .light).impactOccurred()
    }

    @MainActor
    static func success() {
        UINotificationFeedbackGenerator().notificationOccurred(.success)
    }

    @MainActor
    static func error() {
        UINotificationFeedbackGenerator().notificationOccurred(.error)
    }
}

enum ImageCompressor {
    static func compressJPEG(_ image: UIImage, maxDimension: CGFloat = 1024, quality: CGFloat = 0.82) -> Data? {
        let size = image.size
        let maxSide = max(size.width, size.height)
        let targetImage: UIImage
        if maxSide > maxDimension, maxSide > 0 {
            let scale = maxDimension / maxSide
            let newSize = CGSize(width: floor(size.width * scale), height: floor(size.height * scale))
            let renderer = UIGraphicsImageRenderer(size: newSize)
            targetImage = renderer.image { _ in
                image.draw(in: CGRect(origin: .zero, size: newSize))
            }
        } else {
            targetImage = image
        }
        return targetImage.jpegData(compressionQuality: quality)
    }
}
