import { createWorker, OEM, PSM, type Page, type Worker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import french from "@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz?url";
import {
  rotatePage,
  enhancePrint,
  titleImage,
  cropPage,
  type ScanPage,
} from "./scanImages";
import type { Block } from "./scanText";

async function startReader() {
  const langPath = new URL(".", new URL(french, location.href)).href;
  try {
    return await new Promise<Worker>((resolve, reject) => {
      createWorker("fra", OEM.LSTM_ONLY, {
        workerPath,
        workerBlobURL: false,
        langPath,
        // A Vite dev query can hide the .js suffix used to identify a core file.
        corePath: corePath.endsWith(".js") ? corePath : corePath + "#core.js",
        cacheMethod: "none",
        errorHandler: reject,
      }).then(resolve, reject);
    });
  } catch {
    throw new Error(
      "Moteur de lecture indisponible. Lancez une première analyse avec une connexion.",
    );
  }
}

function readLines(data: Page) {
  return (data.blocks ?? [])
    .flatMap((block) =>
      block.paragraphs.flatMap((paragraph) =>
        paragraph.lines.map((line) => ({
          text: line.text.trim(),
          box: line.bbox,
          indent: line.bbox.x0 - block.bbox.x0,
        })),
      ),
    )
    .filter((line) => line.text);
}

// Compare uncertain long words only with terms repeated on the same page.
function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const old = row[j];
      row[j] = Math.min(
        old + 1,
        row[j - 1] + 1,
        prev + Number(a[i - 1] !== b[j - 1]),
      );
      prev = old;
    }
  }
  return row[b.length];
}
function repairTitle(title: string, body: string) {
  const counts = new Map<string, number>();
  for (const term of body.toLowerCase().match(/\p{L}{8,40}/gu) ?? [])
    counts.set(term, (counts.get(term) ?? 0) + 1);
  return title.replace(/\b,$/, "").replace(/\p{L}{8,40}/gu, (word) => {
    const lower = word.toLowerCase();
    if (counts.has(lower)) return word;
    const options = [...counts].filter(
      ([term, n]) =>
        n >= 2 &&
        Math.abs(term.length - word.length) <= 2 &&
        distance(lower, term) <= 3,
    );
    if (options.length !== 1) return word;
    const term = options[0][0];
    return word[0] === lower[0] ? term : term[0].toUpperCase() + term.slice(1);
  });
}

async function pageText(worker: Worker, page: ScanPage, first: boolean) {
  let image = cropPage(page);
  enhancePrint(image);
  const automatic = page.region === "auto";
  await worker.setParameters({
    tessedit_pageseg_mode: automatic ? PSM.AUTO : PSM.SINGLE_BLOCK,
  });
  let { data } = await worker.recognize(
    image,
    { rotateAuto: true },
    { text: true, blocks: true },
  );
  let lines = readLines(data);
  const vertical = lines.filter(
    ({ box: b }) => b.y1 - b.y0 > 2 * (b.x1 - b.x0),
  );
  if (automatic && vertical.length >= 3 && vertical.length > lines.length / 2) {
    const clockwise = vertical[0].box.x0 < vertical.at(-1)!.box.x0;
    image = rotatePage(image, clockwise);
    data = (
      await worker.recognize(
        image,
        { rotateAuto: true },
        { text: true, blocks: true },
      )
    ).data;
    lines = readLines(data);
  }
  if (!lines.length) return data.text;
  const portions = lines.findIndex((line) =>
    /^(?:pour\s+)?\d+\s*(?:pers|pièces|parts|portions)/i.test(line.text),
  );
  // Ignore stray text outside the book above a headline and serving count.
  if (automatic && first && portions > 0) {
    const heading = lines[portions - 1];
    const body = lines[portions].box;
    const { box } = heading;
    if (
      box.y1 - box.y0 > 1.4 * (body.y1 - body.y0) &&
      box.y1 < body.y0 &&
      box.x1 - box.x0 > image.width / 4
    ) {
      lines.splice(0, portions - 1);
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
      const title = await worker.recognize(
        titleImage(image, box, data.rotateRadians ?? 0),
      );
      if (title.data.text.trim() && title.data.confidence >= 60)
        heading.text = title.data.text.trim();
    }
  }
  if (first && automatic && portions > 0) {
    lines[0].text = repairTitle(
      lines[0].text,
      lines
        .slice(1)
        .map((l) => l.text)
        .join(" "),
    );
  }
  return lines
    .map(({ text, indent, box }) =>
      indent > (box.y1 - box.y0) * 0.35 ? "  " + text : text,
    )
    .join("\n");
}

export async function scanPages(
  pages: ScanPage[],
  review = false,
): Promise<Block[]> {
  const worker = await startReader();
  try {
    const blocks = [];
    for (const page of pages) {
      const text = await pageText(worker, page, blocks.length === 0);
      if (!review && !text.trim())
        throw new Error(
          "Page " +
            (blocks.length + 1) +
            " illisible. Recadrez-la avant de réessayer.",
        );
      blocks.push({ region: page.region, text });
    }
    return blocks;
  } finally {
    await worker.terminate();
  }
}
