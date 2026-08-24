import sharp from "sharp";

export async function validPngFile(name: string, width: number, height = width): Promise<File> {
  const bytes = await sharp({
    create: { width, height, channels: 4, background: "#304ffe" },
  }).png().toBuffer();
  return new File([bytes], name, { type: "image/png" });
}
