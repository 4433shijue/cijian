// Local palette studies for the style chooser. No model or author images are used.
import { chromium } from "playwright";
import { readFile, writeFile } from "node:fs/promises";
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const render = async (path, source, scale) => {
    const result = await page.evaluate(
      async ({ source, scale }) => {
        const c = document.createElement("canvas"),
          g = c.getContext("2d");
        if (source) {
          const i = new Image();
          i.src = source;
          await i.decode();
          c.width = scale;
          c.height = Math.round((i.height * scale) / i.width);
          g.drawImage(i, 0, 0, c.width, c.height);
        } else {
          const colors = [
            ["7da0bc", "f6d8c4", "6e7793", "37617b", "193e4b", "ed9864"],
            ["9c9ac8", "ffc6b2", "ab779b", "75648c", "622c56", "ffe5ae"],
            ["d3cfc9", "fbedd7", "a2aea2", "819993", "536b5e", "ecb59c"],
            ["45b5ee", "fffff8", "779ece", "228a98", "104666", "ef5453"],
            ["f7eed9", "fdf9ea", "99cabc", "74a893", "386b68", "db9772"],
            ["513b35", "eac675", "795034", "494c30", "202420", "bf6130"],
            ["8eafc4", "e2e6da", "869b9a", "426864", "213d35", "b96343"],
          ];
          c.width = 7 * 300;
          c.height = 178;
          colors.forEach((set, index) => {
            let seed = 15413;
            const rand = () =>
              (seed = (seed * 16807) % 2147483647) / 2147483647;
            const p = set.map((x) => "#" + x);
            g.save();
            g.translate(index * 300, 0);
            g.beginPath();
            g.rect(0, 0, 300, 178);
            g.clip();
            function poly(points, color) {
              g.fillStyle = color;
              g.beginPath();
              points.forEach(([x, y]) => g.lineTo(x, y));
              g.closePath();
              g.fill();
            }
            const wash = (a, b, from, to) => {
              const fill = g.createLinearGradient(0, a, 0, b);
              fill.addColorStop(0, from);
              fill.addColorStop(1, to);
              return fill;
            };
            g.fillStyle = wash(0, 102, p[0], p[1]);
            g.fillRect(0, 0, 300, 109);
            for (let i = 0; i < 120; i++) {
              g.globalAlpha = 0.16;
              g.fillStyle = p[1];
              g.beginPath();
              g.ellipse(
                78 + rand() * 56,
                36 + rand() * 12,
                rand() * 32,
                rand() * 6,
                0,
                0,
                7,
              );
              g.fill();
            }
            g.globalAlpha = 0.86;
            for (let k = 0; k < 2; k++) {
              const points = [[0, 115]];
              for (let x = 0; x <= 300; x++)
                points.push([
                  x,
                  55 +
                    k * 21 +
                    13 * Math.sin(x / 28 + k) +
                    11 * Math.cos(x / 45 + k) +
                    rand() * 2,
                ]);
              poly([...points, [300, 115]], wash(47, 112, p[2 + k], p[1]));
            }
            g.globalAlpha = 1;
            g.fillStyle = wash(106, 178, p[1], p[3]);
            g.fillRect(0, 106, 300, 72);
            for (let i = 0; i < 620; i++) {
              g.globalAlpha = rand() * 0.45;
              g.fillStyle = rand() > 0.5 ? p[1] : p[2];
              g.fillRect(rand() * 300, 107 + rand() * 71, rand() * 20, 0.6);
            }
            g.globalAlpha = 1;
            poly(
              [
                [0, 100],
                [99, 106],
                [182, 116],
                [0, 119],
              ],
              p[3],
            );
            function pine(x, y, h, col) {
              g.fillStyle = col;
              g.fillRect(x, y - h, 1, h);
              for (let j = 0; j < 16; j++) {
                const a = (j * h) / 20,
                  b = a * (0.1 + rand() * 0.17);
                poly(
                  [
                    [x, y - h + a],
                    [x - b, y - h + a + h * 0.19],
                    [x + b, y - h + a + h * 0.2],
                  ],
                  col,
                );
              }
            }
            for (let t = 0; t < 65; t++) {
              const x = rand() * 154;
              pine(
                x,
                110,
                9 + rand() * 46 * (1 - x / 165),
                rand() > 0.5 ? p[3] : p[4],
              );
            }
            poly(
              [
                [90, 88],
                [119, 88],
                [119, 112],
                [90, 112],
              ],
              p[1],
            );
            poly(
              [
                [119, 88],
                [137, 98],
                [137, 112],
                [119, 112],
              ],
              p[2],
            );
            poly(
              [
                [83, 98],
                [94, 82],
                [124, 82],
                [138, 99],
              ],
              p[5],
            );
            poly(
              [
                [112, 99],
                [124, 82],
                [138, 99],
              ],
              p[4],
            );
            g.fillStyle = p[4];
            g.fillRect(96, 101, 5, 11);
            g.fillRect(106, 101, 7, 5);
            g.fillStyle = p[5];
            g.fillRect(107, 102, 5, 3);
            g.fillRect(122, 100, 6, 6);
            for (let t = 0; t < 14; t++) {
              const x = rand() * 90;
              pine(x, 124, 36 + rand() * 66, p[4]);
            }
            poly(
              [
                [0, 116],
                [110, 119],
                [0, 144],
              ],
              p[4],
            );
            poly(
              [
                [205, 138],
                [243, 138],
                [235, 142],
                [213, 142],
              ],
              p[4],
            );
            poly(
              [
                [223, 114],
                [223, 137],
                [209, 137],
              ],
              p[1],
            );
            poly(
              [
                [225, 116],
                [225, 137],
                [236, 137],
              ],
              p[5],
            );
            for (let i = 0; i < 500; i++) {
              g.globalAlpha = 0.38;
              g.fillStyle = i % 2 ? p[1] : p[3];
              g.fillRect(rand() * 300, 142 + rand() * 36, rand() * 8, 0.7);
            }
            g.globalAlpha = 1;
            const art = g.getImageData(index * 300, 0, 300, 178),
              data = art.data;
            for (let j = 0; j < data.length; j += 4) {
              const grain = (rand() - 0.5) * [6, 10, 14, 0, 48, 42, 20][index];
              for (let k = 0; k < 3; k++) data[j + k] = data[j + k] + grain;
            }
            g.putImageData(art, index * 300, 0);
            g.restore();
          });
        }
        return c.toDataURL("image/webp", 0.86);
      },
      { source, scale },
    );
    await writeFile(
      "src/assets/" + path + ".webp",
      Buffer.from(result.split(",")[1], "base64"),
    );
  };
  await render("style-studies-v4");
  for (const [name, size] of [
    ["paper-button", 380],
    ["leaf-corner-v1", 420],
  ])
    await render(
      name + "-small",
      "data:image/webp;base64," +
        (await readFile("src/assets/" + name + ".webp")).toString("base64"),
      size,
    );
} finally {
  await browser.close();
}
