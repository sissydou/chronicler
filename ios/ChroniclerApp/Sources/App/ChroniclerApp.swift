import SwiftUI

@main
struct ChroniclerApp: App {
    @State private var appState = AppState()

    private var preferredScheme: ColorScheme? {
        switch appState.appearanceMode {
        case "dark": return .dark
        case "light": return .light
        default: return nil
        }
    }

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(appState)
                .preferredColorScheme(preferredScheme)
        }
    }
}

struct RootView: View {
    @Environment(AppState.self) private var appState

    var body: some View {
        @Bindable var state = appState

        if appState.isConnected {
            TabView(selection: $state.selectedTab) {
                SessionListView()
                    .tabItem {
                        Label("对话", systemImage: "bubble.left.and.bubble.right.fill")
                    }
                    .tag(0)

                LibraryView()
                    .tabItem {
                        Label("角色库", systemImage: "person.2.fill")
                    }
                    .tag(1)

                SettingsView()
                    .tabItem {
                        Label("设置", systemImage: "slider.horizontal.3")
                    }
                    .tag(2)
            }
            .tint(.emeraldAccent)
        } else {
            ServerSetupView()
        }
    }
}

extension Color {
    static let emeraldAccent = Color(red: 0.06, green: 0.72, blue: 0.51)
}
