import Foundation

/// Takes a stream of bytes apart into server-sent events. An empty line ends an
/// event, and `AsyncBytes.lines` leaves empty lines out, so it can't be used.
struct EventReader {
    struct Event: Equatable { let name: String; let data: String }

    private var line: [UInt8] = []
    private var name = "message"
    private var data: [String] = []

    /// The event this byte completed, if it did.
    mutating func take(_ byte: UInt8) -> Event? {
        guard byte == 0x0A else {
            line.append(byte)
            return nil
        }
        if line.last == 0x0D { line.removeLast() }
        let text = String(decoding: line, as: UTF8.self)
        line.removeAll(keepingCapacity: true)

        if text.isEmpty {
            defer {
                name = "message"
                data = []
            }
            return data.isEmpty ? nil : Event(name: name, data: data.joined(separator: "\n"))
        }
        if text.hasPrefix("event:") {
            name = String(text.dropFirst(6)).trimmed
        } else if text.hasPrefix("data:") {
            data.append(String(text.dropFirst(5)).trimmed)
        }
        return nil
    }
}
