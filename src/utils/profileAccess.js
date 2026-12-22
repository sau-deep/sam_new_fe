// Wait for the initial health check before allowing the profile to fetch account data.
export function profileAccess(network, offlineSession) {
  if (!network.isOnline || offlineSession) return "offline";
  return network.serverHealth === "up" ? "online" : "checking";
}
