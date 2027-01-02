import CoreText
import SwiftUI
import UIKit

extension Color {
    /// 0xRRGGBB
    init(rgb: UInt32) {
        self.init(.sRGB, red: Double((rgb >> 16) & 0xFF) / 255, green: Double((rgb >> 8) & 0xFF) / 255, blue: Double(rgb & 0xFF) / 255)
    }

    /// "#RRGGBB", the way a card writes its colour.
    init(hex: String) {
        self.init(rgb: UInt32(hex.replacingOccurrences(of: "#", with: ""), radix: 16) ?? 0xFFCB45)
    }

    fileprivate init(day: UInt32, night: UInt32) {
        self.init(uiColor: UIColor { traits in
            let rgb = traits.userInterfaceStyle == .dark ? night : day
            return UIColor(red: CGFloat((rgb >> 16) & 0xFF) / 255, green: CGFloat((rgb >> 8) & 0xFF) / 255, blue: CGFloat(rgb & 0xFF) / 255, alpha: 1)
        })
    }
}

/// The colours of the web's card look (src/card.css), by day and by night.
enum Tint {
    static let ink = Color(day: 0x1D1A33, night: 0xF4F2FF)
    static let page = Color(day: 0xF2F4FB, night: 0x15131F)
    static let panel = Color(day: 0xFFFFFF, night: 0x24213A)
    static let muted = Color(day: 0x57536F, night: 0xB9B5D0)
    static let line = Color(day: 0xD5D3E2, night: 0x3D3858)
    static let edge = Color(day: 0x8B87A6, night: 0x77728F)
    static let solid = Color(day: 0x1D1A33, night: 0xF4F2FF)
    static let onSolid = Color(day: 0xFFFFFF, night: 0x1D1A33)
    static let warn = Color(day: 0xFFF0C2, night: 0x4A3B12)
    static let danger = Color(day: 0xA8112A, night: 0xFFB3BD)

    /// The same by day and by night.
    static let night = Color(rgb: 0x1D1A33)
    static let box = Color(day: 0x1D1A33, night: 0x0E0C18)
    static let boxRaise = Color(rgb: 0x39345A)
    static let boxMuted = Color(rgb: 0xD9D6EA)
    static let hot = Color(rgb: 0xFFCB45)
    static let mint = Color(rgb: 0x45CDB4)
    static let peach = Color(rgb: 0xFF86AC)
    static let grass = Color(rgb: 0x9AD65A)
    static let wisteria = Color(rgb: 0xC9A8FF)
    static let narrator = Color(rgb: 0xC9C6DA)
    static let alarm = Color(rgb: 0xC9162B)
}

/// The two voices on the page: a poster face for names and titles, the
/// system's for everything that is read.
enum Lettering {
    static let poster = "ZCOOLQingKeHuangYou-Regular"

    /// Done once, before the first view. Without it the system's face is used.
    static func load() {
        let name = poster
        guard let url = Bundle.main.url(forResource: name, withExtension: "ttf") ?? Bundle.main.url(forResource: name, withExtension: "ttf", subdirectory: "Fonts") else { return }
        CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
    }
}

@MainActor
extension Font {
    static func poster(_ size: CGFloat) -> Font {
        .custom(Lettering.poster, fixedSize: grown(size))
    }

    static func text(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .system(size: grown(size), weight: weight)
    }

    /// Follows the reader's text size, up to where the layout still holds.
    private static func grown(_ size: CGFloat) -> CGFloat {
        min(UIFontMetrics.default.scaledValue(for: size), size * 1.35)
    }
}

// MARK: - Shapes

/// A parallelogram: the shape of name tags, tabs and choices.
struct Slant: Shape {
    var lean: CGFloat = 12
    var left = true
    var right = true

    nonisolated func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + (left ? lean : 0), y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX - (right ? lean : 0), y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// A block whose lower edge climbs to the right.
struct Foot: Shape {
    var drop: CGFloat = 26

    nonisolated var animatableData: CGFloat {
        get { drop }
        set { drop = newValue }
    }

    nonisolated func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY - drop))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// A block whose upper edge climbs to the right.
struct Brow: Shape {
    var drop: CGFloat = 18

    nonisolated func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: rect.minX, y: rect.minY + drop))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
        path.addLine(to: CGPoint(x: rect.maxX, y: rect.maxY))
        path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
        path.closeSubpath()
        return path
    }
}

/// The printed dots over every block of colour.
struct Dots: View {
    var strength: Double = 0.5

    private static let tile: UIImage = {
        let size = CGSize(width: 18, height: 18)
        return UIGraphicsImageRenderer(size: size).image { context in
            UIColor.white.setFill()
            context.cgContext.fillEllipse(in: CGRect(x: 6.2, y: 6.2, width: 5.6, height: 5.6))
        }
    }()

    var body: some View {
        Image(uiImage: Self.tile)
            .resizable(resizingMode: .tile)
            .opacity(strength)
            .accessibilityHidden(true)
            .allowsHitTesting(false)
    }
}

/// The mark of the web: a page that leans.
struct BrandMark: View {
    var size: CGFloat = 34

    var body: some View {
        ZStack {
            Slant(lean: size * 0.12).fill(Tint.solid)
            VStack(alignment: .leading, spacing: size * 0.1) {
                stroke(0.38)
                stroke(0.3)
                stroke(0.36)
            }
        }
        .frame(width: size * 0.88, height: size * 0.88)
        .accessibilityHidden(true)
    }

    private func stroke(_ length: CGFloat) -> some View {
        Capsule().fill(Tint.onSolid).frame(width: size * length, height: size * 0.085)
    }
}
