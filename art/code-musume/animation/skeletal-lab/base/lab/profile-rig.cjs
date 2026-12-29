// Read the live posed WebGL color buffer for every reference exposure.
// Map an upright bind back to the drawing axes for the reference measurements.
// This is a measurement camera only. It does not affect the displayed pose.
const fs = require("node:fs");
module.exports = async (p, version) => {
  const {
    pts,
    face: [w, h, x0, y0],
  } = JSON.parse(fs.readFileSync("lab/offsets.json"));
  const fd = fs.openSync("lab/eyes-" + version + ".rgb", "w");
  try {
    await p.exposeFunction("receiveRGB", (buf) => {
      fs.writeSync(fd, Buffer.from(buf, "base64"));
    });
    await p.evaluate(
      async ({ pts, w, h, x0, y0, upright }) => {
        const { a, data } = rig;
        const tex = document.createElement("canvas");
        tex.width = 536;
        tex.height = 400;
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
          const b = a.bone("expression"),
            th = (b.rotation * Math.PI) / 180;
          view.draw(a, { x: b.x, y: b.y, zoom: 2 });
          g.resetTransform();
          g.clearRect(0, 0, w, h);
          g.translate((upright ? 162.875 : 166) - x0, (upright ? 213.345 : 213) - y0);
          g.rotate(th - (upright ? Math.atan2(15.17, 106.57) : 0));
          g.drawImage(tex, -134, -100, 268, 200);
          const pixels = g.getImageData(0, 0, w, h).data;
          const rgb = new Uint8Array(w * h * 3);
          for (let j = 0; j < w * h; j++) {
            rgb[3 * j] = pixels[4 * j];
            rgb[3 * j + 1] = pixels[4 * j + 1];
            rgb[3 * j + 2] = pixels[4 * j + 2];
          }
          for (let j = 0; j < rgb.length; j += 16384)
            blocks.push(String.fromCharCode(...rgb.subarray(j, j + 16384)));
          if (!(n % 16) || n === pts.length - 1) {
            await window.receiveRGB(btoa(blocks.join("")));
            blocks = [];
          }
        }
        view.dispose();
      },
      { pts, w, h, x0, y0, upright: Number(version) >= 16 },
    );
  } finally {
    fs.closeSync(fd);
  }
  const size = fs.statSync("lab/eyes-" + version + ".rgb").size;
  if (size !== w * h * 3 * pts.length) throw Error("Incomplete RGB export");
  console.log("V" + version + " rendered " + pts.length + " eye pairs");
};
