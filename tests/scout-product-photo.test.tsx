import { isValidElement, type ReactElement } from "react";
import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  state: [] as unknown[],
  stateIndex: 0,
  prepare: vi.fn(),
  discard: vi.fn(),
  save: vi.fn(),
  process: vi.fn(),
}));

vi.mock("react", async (importOriginal) => ({
  ...await importOriginal<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = mocks.stateIndex++;
    if (!(index in mocks.state)) mocks.state[index] = initial;
    return [mocks.state[index], (value: unknown) => { mocks.state[index] = value; }];
  },
  useEffect: () => {},
  useRef: (value: unknown) => ({ current: value }),
  useCallback: (callback: unknown) => callback,
}));
vi.mock("next/link", () => ({ default: "a" }));
vi.mock("@/features/scout/process-scout-image", () => ({ processScoutImage: mocks.process }));
vi.mock("@/features/admin/services/scout-admin-service", () => ({
  prepareScoutUploadAction: mocks.prepare,
  discardScoutUploadAction: mocks.discard,
  createScoutDraftAction: mocks.save,
}));

import { AdminScoutCapture } from "@/components/admin/admin-scout-capture";

type CaptureNodeProps = {
  children?: unknown;
  type?: string;
  role?: string;
  disabled?: boolean;
  onChange?: (event: { target: { files: File[] } }) => void;
};

function elements(node: unknown): ReactElement<CaptureNodeProps>[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  return isValidElement<CaptureNodeProps>(node) ? [node, ...elements(node.props.children)] : [];
}

function renderProductCapture() {
  mocks.stateIndex = 0;
  return AdminScoutCapture({
    cities: [], categories: [], venues: [{ id: "venue-test", name: "Local de prueba", cityId: null }],
    initialType: "product", initialVenueId: "venue-test",
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
  mocks.state.length = 0;
  vi.clearAllMocks();
});

it("keeps the product draft after a thumbnail upload failure and saves it on retry", async () => {
  const draft = { name: "Producto de prueba" };
  const NativeFormData = FormData;
  vi.stubGlobal("FormData", class extends NativeFormData {
    constructor(form?: typeof draft | null) {
      super();
      if (arguments.length === 0) return;
      if (form !== draft) throw new TypeError("Expected the current form element");
      this.set("name", form.name);
    }
  });
  const file = new File(["synthetic"], "photo.webp", { type: "image/webp" });
  mocks.process.mockResolvedValue({ cover: file, thumbnail: file });
  const ticket = (id: string) => ({
    ok: true, id, uploads: { cover: { signedUrl: "mock-cover" }, thumbnail: { signedUrl: "mock-thumb" } },
  });
  mocks.prepare.mockResolvedValueOnce(ticket("first-upload")).mockResolvedValueOnce(ticket("retry-upload"));
  mocks.save.mockResolvedValue({ ok: true, type: "product", id: "product-test", venueId: "venue-test" });
  const upload = vi.fn().mockResolvedValue({ ok: true })
    .mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false });
  vi.stubGlobal("fetch", upload);

  const input = elements(renderProductCapture()).find((node) => node.props.type === "file");
  input?.props.onChange?.({ target: { files: [file] } });
  await Promise.resolve();

  async function submit() {
    const event = { currentTarget: draft as typeof draft | null, preventDefault: vi.fn() };
    const pending = renderProductCapture().props.onSubmit(event);
    // React clears currentTarget when dispatch returns, before asynchronous work resumes.
    event.currentTarget = null;
    await pending;
  }

  await submit();
  expect(mocks.save).not.toHaveBeenCalled();
  expect(mocks.discard).toHaveBeenCalledWith("product", "first-upload");
  const afterFailure = elements(renderProductCapture());
  expect(afterFailure.find((node) => node.props.role === "alert")?.props.children).toContain("rechazó la subida");
  expect(afterFailure.find((node) => node.props.type === "submit")?.props.disabled).toBe(false);

  await submit();
  expect(upload).toHaveBeenCalledTimes(4);
  expect(mocks.save).toHaveBeenCalledTimes(1);
  const submitted = mocks.save.mock.calls[0][0] as FormData;
  expect(Object.fromEntries(submitted)).toEqual({ name: draft.name, captureType: "product", uploadId: "retry-upload" });
  expect(mocks.discard).toHaveBeenCalledTimes(1);
  expect(elements(renderProductCapture()).some((node) => node.props.children === "Captura guardada")).toBe(true);
});

it("uploads three gallery photos into one draft in selection order", async () => {
  const files = ["fachada", "entrada", "cartel"].map(name => new File([name], name + ".webp"));
  mocks.process.mockImplementation(async file => ({ cover: file, thumbnail: file }));
  mocks.prepare.mockResolvedValue({
    ok: true, id: "batch", uploads: {
      cover: { signedUrl: "cover" }, thumbnail: { signedUrl: "thumbnail" }, extras: ["detail1", "detail2"],
    },
  });
  const put = vi.fn().mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", put);
  const input = elements(renderProductCapture()).filter(node => node.props.type === "file")[1];
  input.props.onChange?.({ target: { files } });
  await vi.waitFor(() => {
    expect(elements(renderProductCapture()).find(node => node.props.type === "submit")?.props.disabled).toBe(false);
  });
  await renderProductCapture().props.onSubmit({ preventDefault() {}, currentTarget: undefined });
  expect(put.mock.calls.map(([url]) => url)).toEqual(["cover", "thumbnail", "detail1", "detail2"]);
  expect(mocks.save).toHaveBeenCalledTimes(1);
  expect(mocks.save.mock.calls[0][0].get("extraCount")).toBe("2");
});
