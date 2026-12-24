import { decodeImage } from "./media.js";
import { Client, handle_file } from "@gradio/client";
export async function remote(input, face) {
  const host = face
    ? "https://xintao-gfpgan.hf.space"
    : "https://ibyteohdear-real-esrgan-ai-upscaler.hf.space";
  const expires = Date.now() + 44000;
  const client = await Client.connect(host);
  try {
    const file = handle_file(
      await new Promise((resolve) => input.toBlob(resolve)),
    );
    if (Date.now() > expires) throw Error("Space timed out");
    const { data } = await client.predict(
      face ? "/predict" : "/upscale_image",
      face ? [file, "v1.4", 2] : [file, "4x"],
    );
    const url = new URL(data[0].url || data[0]);
    if (url.origin !== host) throw Error("Unexpected host");
    return await decodeImage(await (await fetch(url)).blob());
  } finally {
    client.close();
  }
}
