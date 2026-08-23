import { describe, expect, it } from "vitest";
import { isPublicIp } from "@/lib/security/ip";

describe("SSRF address blocking", () => {
  it.each(["127.0.0.1", "10.4.5.6", "172.16.5.1", "192.168.1.1", "169.254.169.254", "::1", "fc00::1", "fe80::1", "2001:db8::1"])("blocks %s", (ip) => {
    expect(isPublicIp(ip)).toBe(false);
  });
  it.each(["1.1.1.1", "8.8.8.8", "2606:4700:4700::1111"])("allows public address %s", (ip) => {
    expect(isPublicIp(ip)).toBe(true);
  });
});
