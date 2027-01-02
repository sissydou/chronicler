import ImageIO
import SwiftUI
import UIKit

/// Pictures from the server, kept for as long as there is room.
@MainActor
final class Pictures {
    static let shared = Pictures()

    private let kept = NSCache<NSString, UIImage>()
    private var coming: [String: Task<UIImage?, Never>] = [:]

    private init() {
        kept.totalCostLimit = 120 * 1024 * 1024
    }

    func ready(_ address: String) -> UIImage? {
        kept.object(forKey: address as NSString)
    }

    func load(_ address: String, from server: Server?) async -> UIImage? {
        if let image = ready(address) { return image }
        if let task = coming[address] { return await task.value }
        let task = Task<UIImage?, Never> {
            if address.hasPrefix("data:") {
                guard let comma = address.firstIndex(of: ","), let data = Data(base64Encoded: String(address[address.index(after: comma)...])) else { return nil }
                return await Self.shrink(data)
            }
            guard let server, let data = try? await server.picture(address) else { return nil }
            return await Self.shrink(data)
        }
        coming[address] = task
        let image = await task.value
        coming[address] = nil
        if let image {
            let cost = Int(image.size.width * image.size.height * image.scale * image.scale * 4)
            kept.setObject(image, forKey: address as NSString, cost: cost)
        }
        return image
    }

    func forget() {
        kept.removeAllObjects()
    }

    /// Cards can be posters of several thousand pixels. No screen needs that.
    nonisolated private static func shrink(_ data: Data) async -> UIImage? {
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: 1400,
        ]
        guard let source = CGImageSourceCreateWithData(data as CFData, nil),
              let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else { return nil }
        return UIImage(cgImage: image)
    }

    /// A photo the player picked, small enough to send.
    nonisolated static func jpeg(_ data: Data) async -> Data? {
        guard let image = await shrink(data) else { return nil }
        return image.jpegData(compressionQuality: 0.82)
    }
}

/// A picture that fills its frame, from the top down: faces are at the top.
struct RemotePicture: View {
    let address: String
    @Environment(AppState.self) private var app
    @State private var image: UIImage?

    var body: some View {
        GeometryReader { box in
            if let image = image ?? Pictures.shared.ready(address) {
                Image(uiImage: image)
                    .resizable()
                    .scaledToFill()
                    .frame(width: box.size.width, height: box.size.height, alignment: .top)
                    .clipped()
            }
        }
        .task(id: address) {
            image = await Pictures.shared.load(address, from: app.server)
        }
    }
}

// MARK: - Characters

/// Which picture stands for a character: the drawn one of a built-in character,
/// the card's own picture, or a sign with the first letter of their name.
enum Likeness: Equatable {
    case cutout(String)
    case card(String)
    case sign

    init(_ card: Card, mood: Mood = .calm) {
        switch card.builtin {
        case "ren": self = .cutout("ren-\(mood.rawValue)")
        case "adira", "vex", "mei": self = .cutout(card.builtin ?? "")
        default:
            if let address = card.avatarUrl, !address.isEmpty {
                self = .card(address)
            } else {
                self = .sign
            }
        }
    }
}

/// One of the drawn characters, standing in its frame. They are all 2 by 3.
struct Cutout: View {
    enum Measure {
        /// As wide as this many frames.
        case width(CGFloat)
        /// As tall as this many frames.
        case height(CGFloat)
    }

    let name: String
    let measure: Measure
    /// How far down the head begins, in frames.
    var top: CGFloat = 0
    /// Where the middle is, in frames.
    var center: CGFloat = 0.5

    var body: some View {
        GeometryReader { box in
            let width = self.width(in: box.size)
            Image(name)
                .resizable()
                .frame(width: width, height: width * 1.5)
                .position(x: box.size.width * center, y: box.size.height * top + width * 0.75)
        }
    }

    private func width(in size: CGSize) -> CGFloat {
        switch measure {
        case .width(let share): return size.width * share
        case .height(let share): return size.height * share / 1.5
        }
    }
}

struct Sign: View {
    let name: String

    var body: some View {
        GeometryReader { box in
            Text(String(name.trimmed.prefix(1)).uppercased())
                .font(.custom(Lettering.poster, fixedSize: min(box.size.width, box.size.height) * 0.62))
                .foregroundStyle(.white)
                .frame(width: box.size.width, height: box.size.height)
        }
    }
}

/// A character filling a block of their colour.
struct Portrait: View {
    let card: Card
    var mood: Mood = .calm
    /// How wide a drawn character is, in frames.
    var width: CGFloat = 1.24
    var top: CGFloat = 0.06

    var body: some View {
        ZStack {
            Color(hex: card.colorHex)
            Dots()
            switch Likeness(card, mood: mood) {
            case .cutout(let name): Cutout(name: name, measure: .width(width), top: top)
            case .card(let address): RemotePicture(address: address)
            case .sign: Sign(name: card.name)
            }
        }
        .clipped()
        // Clipping hides what sticks out but still lets it take taps.
        .contentShape(Rectangle())
        .accessibilityHidden(true)
    }
}

/// A small square face.
struct FaceTile: View {
    let card: Card
    var size: CGFloat = 48

    var body: some View {
        Portrait(card: card, width: 2.5, top: -0.22)
            .frame(width: size, height: size)
            .clipShape(RoundedRectangle(cornerRadius: size * 0.25))
    }
}

/// A character standing in a scene. Those with only a card picture hold it up
/// like a poster.
struct Standing: View {
    let card: Card
    var mood: Mood = .calm
    var height: CGFloat = 0.8
    var top: CGFloat = 0.08
    var center: CGFloat = 0.5
    /// How tall a card or a sign is, in frames.
    var poster: CGFloat = 0.46
    /// Only the letter, even if there is a picture.
    var signOnly = false

    var body: some View {
        switch look {
        case .cutout(let name): Cutout(name: name, measure: .height(height), top: top, center: center)
        case .card(let address): held { RemotePicture(address: address) }
        case .sign: held { Sign(name: card.name) }
        }
    }

    private var look: Likeness {
        let own = Likeness(card, mood: mood)
        if signOnly, case .card = own { return .sign }
        return own
    }

    private func held<Inside: View>(@ViewBuilder _ inside: @escaping () -> Inside) -> some View {
        GeometryReader { box in
            let tall = box.size.height * poster
            ZStack {
                Color(hex: card.colorHex)
                Dots()
                inside()
            }
            .frame(width: tall / 1.5, height: tall)
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(.white, lineWidth: max(4, tall * 0.022)) }
            .shadow(color: .black.opacity(0.35), radius: 24, y: 14)
            .rotationEffect(.degrees(-2))
            .position(x: box.size.width * center, y: box.size.height * (top + 0.03) + tall / 2)
        }
    }
}
