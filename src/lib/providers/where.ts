// Where a model server lives: on this machine or network, or out on the internet.

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}

/** True for this computer, the local network and names only a local network
 *  knows (a Docker service, "nas.local"). False whenever it is not certain. */
export function isPrivateAddress(url: string): boolean {
  if (url.startsWith("/") && !url.startsWith("//")) return true;
  const h = hostOf(url).toLowerCase();
  if (!h) return false;
  if (h === "localhost" || h === "[::1]" || h.endsWith(".localhost") || h.endsWith(".local") || h === "host.docker.internal") return true;
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (ip) {
    const [a, b] = [Number(ip[1]), Number(ip[2])];
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
  }
  return !h.includes(".") && !h.includes(":");
}
