function toInteger(ip) {
  const parts = String(ip).split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    throw new Error("IP address must be a valid IPv4 address");
  }
  return parts.reduce((value, part) => (value * 256) + part, 0);
}

function fromInteger(value) {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join(".");
}

export function cidrDetails(cidr) {
  const [address, prefixText] = cidr.split("/");
  const prefix = Number(prefixText);
  if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(address) || prefix < 0 || prefix > 32) {
    throw new Error("CIDR must be a valid IPv4 network, for example 192.168.1.0/24");
  }
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const network = (toInteger(address) & mask) >>> 0;
  const broadcast = (network | (~mask >>> 0)) >>> 0;
  const first = prefix >= 31 ? network : network + 1;
  const last = prefix >= 31 ? broadcast : broadcast - 1;
  return {
    network: fromInteger(network),
    broadcast: fromInteger(broadcast),
    first: fromInteger(first),
    last: fromInteger(last),
    total: broadcast - network + 1,
    usable: Math.max(0, last - first + 1)
  };
}

export function expandCidr(cidr) {
  const details = cidrDetails(cidr);
  if (details.usable > 1000000) {
    throw new Error("This IP range is too large to expand; use a smaller subnet for address-level tracking");
  }
  return Array.from({ length: details.usable }, (_, index) => {
    const value = toInteger(details.first) + index;
    return fromInteger(value);
  });
}

export function addressRangeDetails(startIp, endIp) {
  const start = toInteger(startIp);
  const end = toInteger(endIp);
  if (start > end) throw new Error("Starting IP must not be greater than ending IP");
  const total = end - start + 1;
  if (total > 1000000) throw new Error("This IP range is too large to expand");
  return { first: fromInteger(start), last: fromInteger(end), total, usable: total };
}

export function expandAddressRange(startIp, endIp) {
  const details = addressRangeDetails(startIp, endIp);
  return Array.from({ length: details.total }, (_, index) => fromInteger(toInteger(details.first) + index));
}

export function rangeAddresses(range) {
  return range.startIp && range.endIp
    ? expandAddressRange(range.startIp, range.endIp)
    : expandCidr(range.cidr);
}
