// Read the live posed WebGL color buffer for every reference exposure.
// The same body-space sampling grid is used for V13 and V14.
const fs = require("node:fs");
module.exports = async (p, version) => {
  const {
    pts,
    body: [w, h, x0, y0],
  } = JSON.parse(fs.readFileSync("lab/offsets.json"));
  const fd = fs.openSync("lab/action-" + version + ".rgb", "w");
  try {
    await p.exposeFunction("receiveRGB", (buf) => {
      fs.writeSync(fd, Buffer.from(buf, "base64"));
    });
    await p.evaluate(
      async ({ pts, w, h, x0, y0 }) => {
        const { a, data } = rig;
        const tex = document.createElement("canvas");
        tex.width = w * 2;
        tex.height = h * 2;
        const view = poseView(tex);
        const img = document.createElement("canvas");
        img.width = w;
        img.height = h;
        const g = img.getContext("2d", { willReadFrequently: true });
        g.imageSmoothingQuality = "high";
        let blocks = [];
        for (const [n, { i, index, t }] of pts.entries()) {
          if (!index) a.play(data.catalog[i].id, { loop: false, mix: 0 });
          a.update(Math.max(0, t - a.time));
          view.draw(a, { x: x0 + w / 2 - 166, y: 729 - y0 - h / 2, zoom: 2 });
          g.resetTransform();
          g.fillStyle = "#e0ebf7";
          g.fillRect(0, 0, w, h);
          g.drawImage(tex, 0, 0, w, h);
          const pixels = g.getImageData(0, 0, w, h).data;
          const rgb = new Uint8Array(w * h * 3);
          for (let j = 0; j < w * h; j++) {
            rgb[3 * j] = pixels[4 * j];
            rgb[3 * j + 1] = pixels[4 * j + 1];
            rgb[3 * j + 2] = pixels[4 * j + 2];
          }
          for (let j = 0; j < rgb.length; j += 16384)
            blocks.push(String.fromCharCode(...rgb.subarray(j, j + 16384)));
          if (!(n % 4) || n === pts.length - 1) {
            await window.receiveRGB(btoa(blocks.join("")));
            blocks = [];
          }
        }
        view.dispose();
      },
      { pts, w, h, x0, y0 },
    );
  } finally {
    fs.closeSync(fd);
  }
  const size = fs.statSync("lab/action-" + version + ".rgb").size;
  if (size !== w * h * 3 * pts.length) throw Error("Incomplete RGB export");
  console.log("V" + version + " rendered " + pts.length + " arm expressions");
};
