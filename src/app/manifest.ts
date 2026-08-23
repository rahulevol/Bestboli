import type { MetadataRoute } from "next";
import { brand } from "@/config/brand";

export default function manifest(): MetadataRoute.Manifest {
  return { name: brand.name, short_name: brand.shortName, description: brand.description, start_url: "/", display: "standalone", background_color: brand.background, theme_color: brand.accent };
}
