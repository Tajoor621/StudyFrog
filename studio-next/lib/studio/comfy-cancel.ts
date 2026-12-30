/** Cancel only the queued prompt we own. Targeted interruption is opt-in for
 * the pinned ComfyUI release; old versions might interpret it globally. */
export async function cancelComfyJob(
  base: URL, id: string, request: typeof fetch, targeted: boolean,
): Promise<void> {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return;
  const post = async (path: string, body: object) => {
    try {
      const response = await request(new URL(path, base), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body), redirect: "error", signal: AbortSignal.timeout(2000),
      });
      await response.body?.cancel();
    } catch { /* preserve the original failure */ }
  };
  await post("/queue", { delete: [id] });
  if (targeted) await post("/interrupt", { prompt_id: id });
}
