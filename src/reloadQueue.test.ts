import { describe, expect, it } from "vitest";
import { createReloadQueue } from "./reloadQueue";

const setup = () => {
  const finish: Array<{ resolve: () => void; reject: (error: Error) => void }> = [];
  let time = 0;
  const reload = createReloadQueue(
    () => new Promise<void>((resolve, reject) => { finish.push({ resolve, reject }); }),
    1000,
    () => time,
  );
  return { reload, finish, setTime: (value: number) => { time = value; } };
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("reload queue", () => {
  it("turns a burst of calls into one running and one following reload", async () => {
    const { reload, finish } = setup();
    const calls = [reload(), reload(), reload(), reload()];
    expect(finish.length).toBe(1);
    finish[0].resolve();
    await settle();
    expect(finish.length).toBe(2);
    finish[1].resolve();
    await Promise.all(calls);
    expect(finish.length).toBe(2);
  });

  it("still runs the following reload after a failure and reports each result to its caller", async () => {
    const { reload, finish } = setup();
    const first = reload();
    const second = reload();
    finish[0].reject(new Error("offline"));
    await expect(first).rejects.toThrow("offline");
    await settle();
    finish[1].resolve();
    await second;
    expect(finish.length).toBe(2);
  });

  it("does not wait for a reload that hangs", async () => {
    const { reload, finish, setTime } = setup();
    void reload();
    setTime(1000);
    const next = reload();
    expect(finish.length).toBe(2);
    finish[1].resolve();
    await next;
  });
});
