import SwiftUI

extension EnvironmentValues {
    /// The page lies over another one, so it has a way back.
    @Entry var isOver = false
}

/// A page with its header, which always stays where it is, and for the four
/// places the bar that leads from one to another.
struct Screen<Tools: View, Content: View>: View {
    let title: String
    var isPlace = false
    @ViewBuilder var tools: Tools
    @ViewBuilder var content: Content
    @Environment(Router.self) private var router
    @Environment(\.isOver) private var isOver

    private var hasBar: Bool { isPlace && !isOver }

    var body: some View {
        VStack(spacing: 0) {
            header
            content.frame(maxWidth: .infinity, maxHeight: .infinity)
            if hasBar { PlaceBar() }
        }
    }

    private var header: some View {
        HStack(spacing: 8) {
            if hasBar {
                BrandMark(size: 36).padding(.leading, 8)
            } else {
                IconButton(icon: "chevron.left", label: "返回") { router.back() }
            }
            Text(title)
                .font(.poster(26))
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .foregroundStyle(Tint.ink)
                .accessibilityAddTraits(.isHeader)
            Spacer(minLength: 8)
            tools
        }
        .padding(.horizontal, 8)
        .frame(height: 56)
        .background(Tint.page.ignoresSafeArea(edges: .top))
        .overlay(alignment: .bottom) { Rectangle().fill(Tint.ink).frame(height: 2) }
        .zIndex(1)
    }
}

/// The four places, slanted like the web's.
private struct PlaceBar: View {
    @Environment(Router.self) private var router

    private struct Place: Identifiable {
        let id: String
        let icon: String
        let page: Page
    }

    private static let places = [
        Place(id: "角色", icon: "person.2.fill", page: .home),
        Place(id: "世界", icon: "globe.asia.australia.fill", page: .worlds),
        Place(id: "存档", icon: "bookmark.fill", page: .saves),
        Place(id: "设置", icon: "slider.horizontal.3", page: .settings),
    ]

    var body: some View {
        HStack(spacing: -4) {
            ForEach(Self.places) { place in
                let on = place.page == router.place
                Button { router.visit(place.page) } label: {
                    VStack(spacing: 3) {
                        Image(systemName: place.icon).font(.system(size: 17, weight: .bold))
                        Text(place.id).font(.system(size: 12, weight: .black))
                    }
                    .foregroundStyle(on ? Tint.night : .white)
                    .frame(maxWidth: .infinity)
                    .frame(height: 50)
                    .background(on ? Tint.hot : Color.clear, in: Slant(lean: 10))
                    .contentShape(Rectangle())
                }
                .buttonStyle(PressButton())
                .accessibilityAddTraits(on ? .isSelected : [])
            }
        }
        .padding(.horizontal, 10)
        .padding(.top, 8)
        .padding(.bottom, 4)
        .background(Tint.night.ignoresSafeArea(edges: .bottom))
        .accessibilityElement(children: .contain)
        .accessibilityLabel("主导航")
    }
}

/// Said on every place while no model is connected.
struct MuteNotice: View {
    @Environment(AppState.self) private var app
    @Environment(Router.self) private var router

    var body: some View {
        if app.isMute {
            HStack(spacing: 12) {
                Text("还没接上模型，角色现在说不了话。")
                    .font(.text(15, .bold))
                    .foregroundStyle(Tint.ink)
                    .frame(maxWidth: .infinity, alignment: .leading)
                Button("去接一个") { router.visit(.settings) }
                    .buttonStyle(LinkButton())
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 4)
            .background(Tint.warn)
        }
    }
}
