// Holds the app's copies of the web's rules against what the web's own code
// does, and its models against what a real server answers. On a Mac:
//
//   cd ios/Checks && S=../ChroniclerApp/Sources
//   swiftc -swift-version 6 $S/Core/Story/*.swift $S/Models/*.swift $S/Core/Networking/EventReader.swift main.swift -o /tmp/chronicler-checks
//   /tmp/chronicler-checks
//
// The two .json files are written by: npx tsx scripts/ios-fixtures.ts

import Foundation

struct Fixtures: Decodable {
    struct Text: Decodable {
        let text: String
        let mood: String
        let beats: [[[String]]]
        let delay: Double
        let spoken: String
        let asides: [String]
        let named: String
    }
    struct Color: Decodable {
        let id: String
        let name: String
        let color: String
    }
    struct Scene: Decodable {
        struct Streaming: Decodable {
            let text: String
            let speaker: String
            let replaces: String?
            let extends: String?
        }
        let turns: [ChatTurn]
        let streaming: Streaming?
        let id: String
        let lines: [[String]]
    }
    let texts: [Text]
    let colors: [Color]
    let scenes: [Scene]
}

struct Answer: Decodable {
    let call: String
    let type: String
    let json: JSONValue
}

func run() throws -> Int {
    var bad = 0
    func same<Value: Equatable>(_ what: String, _ ours: Value, _ theirs: Value) {
        if ours == theirs { return }
        bad += 1
        print("DIFFERENT \(what)\n  app: \(ours)\n  web: \(theirs)")
    }
    let decoder = JSONDecoder()
    decoder.keyDecodingStrategy = .convertFromSnakeCase

    let fixtures = try decoder.decode(Fixtures.self, from: try Data(contentsOf: URL(fileURLWithPath: "fixtures.json")))
    for one in fixtures.texts {
        let name = String(one.text.prefix(24))
        same("mood of \(name)", Mood.of(one.text).rawValue, one.mood)
        let beats = Beat.split(one.text).map { beat in beat.parts.map { [$0.action ? "act" : "say", $0.text] } }
        same("lines of \(name)", beats, one.beats)
        same("delay of \(name)", Beat.delay(for: one.text), one.delay / 1000)
        let heard = Words.splitAsides(one.text)
        same("speech in \(name)", heard.spoken, one.spoken)
        same("asides in \(name)", heard.asides, one.asides)
        same("names in \(name)", Words.named(one.text, char: "Ren$1", user: "林\\远"), one.named)
    }
    for one in fixtures.colors {
        same("colour of \(one.name)", CardColor.picked(for: one.id, name: one.name), one.color)
    }
    for (i, one) in fixtures.scenes.enumerated() {
        let live = one.streaming.map { SceneLines.Streaming(text: $0.text, speaker: $0.speaker, replaces: $0.replaces, extends: $0.extends) }
        let scene = SceneLines(turns: one.turns, streaming: live)
        same("scene \(i)", scene.id, one.id)
        let lines = scene.lines.map { [$0.turnId, $0.speaker ?? "", $0.turnSpeaker ?? "", $0.beat.text] }
        same("lines of scene \(i)", lines, one.lines)
    }

    let answers = try JSONDecoder().decode([Answer].self, from: try Data(contentsOf: URL(fileURLWithPath: "answers.json")))
    for one in answers {
        let data = try JSONEncoder().encode(one.json)
        do {
            switch one.type {
            case "health": _ = try decoder.decode(Health.self, from: data)
            case "settings":
                let settings = Settings(fields: try JSONDecoder().decode([String: JSONValue].self, from: data))
                if one.call.hasPrefix("PUT") { same("who talks", settings.talking?.id, "p1") }
            case "card": _ = try decoder.decode(CardAnswer.self, from: data)
            case "cards": _ = try decoder.decode(CardsAnswer.self, from: data)
            case "worlds": _ = try decoder.decode(WorldsAnswer.self, from: data)
            case "save": _ = try decoder.decode(SaveAnswer.self, from: data)
            case "saves": _ = try decoder.decode(SavesAnswer.self, from: data)
            case "game": _ = try decoder.decode(GameAnswer.self, from: data)
            case "turns": _ = try decoder.decode(TurnsAnswer.self, from: data)
            case "turn": _ = try decoder.decode(TurnAnswer.self, from: data)
            case "scene": _ = try decoder.decode(SceneAnswer.self, from: data)
            case "lines": _ = try decoder.decode(LinesAnswer.self, from: data)
            case "search": _ = try decoder.decode(SearchAnswer.self, from: data)
            case "upload": _ = try decoder.decode(UploadAnswer.self, from: data)
            case "error": _ = try decoder.decode(ErrorAnswer.self, from: data)
            case "created": _ = try decoder.decode(StreamEvent.Created.self, from: data)
            case "piece": _ = try decoder.decode(StreamEvent.Piece.self, from: data)
            case "finished": _ = try decoder.decode(StreamEvent.Finished.self, from: data)
            default: throw CocoaError(.coderInvalidValue)
            }
        } catch {
            bad += 1
            print("UNREADABLE \(one.call)\n  \(error)")
        }
    }

    var reader = EventReader()
    let events = Array(": ping\n\nevent: delta\r\ndata: {\"text\":\"你\"}\r\n\r\ndata: a\ndata: b\n\n".utf8).compactMap { reader.take($0) }
    same("events", events, [EventReader.Event(name: "delta", data: "{\"text\":\"你\"}"), EventReader.Event(name: "message", data: "a\nb")])

    print("\(fixtures.texts.count) texts, \(fixtures.scenes.count) scenes, \(answers.count) answers: \(bad == 0 ? "all the same" : "\(bad) differences")")
    return bad
}

exit(try run() == 0 ? 0 : 1)
