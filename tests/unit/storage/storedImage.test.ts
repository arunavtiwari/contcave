// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import StoredImage from "@/components/ui/StoredImage";

const PHOTO = "https://assets.contcave.com/a.jpg";

type ImageStubProps = { src: string; unoptimized?: boolean; onError: () => void };
let rendered: ImageStubProps;
let root: Root;

vi.mock("next/image", () => ({
  default: (props: ImageStubProps) => {
    rendered = props;
    return null;
  },
}));

const show = (props: { src: string; onError?: () => void }) => act(async () => root.render(createElement(StoredImage, { alt: "", ...props })));
const fail = () => act(async () => rendered.onError());

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  root = createRoot(document.createElement("main"));
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

it("falls back to the original when a size is missing, and reports only if that fails too", async () => {
  const onError = vi.fn();
  await show({ src: PHOTO, onError });
  expect(rendered.unoptimized).toBe(false);

  await fail();
  expect(rendered.unoptimized).toBe(true);
  expect(onError).not.toHaveBeenCalled();

  await fail();
  expect(onError).toHaveBeenCalledTimes(1);
});

it("tries the sizes again when the photo changes", async () => {
  await show({ src: PHOTO });
  await fail();
  await show({ src: "https://assets.contcave.com/b.jpg" });
  expect(rendered.unoptimized).toBe(false);
});
