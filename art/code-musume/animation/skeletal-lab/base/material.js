// Only this preview's canvas. Oblique inner-elbow triangles need a narrow
// footprint across the ink, not the isotropic footprint of the longest axis.
function poseView(canvas) {
  const view = RigPlayer.createView(canvas),
    gl = canvas.getContext("webgl2");
  const af = gl.getExtension("EXT_texture_filter_anisotropic");
  const sample = gl.createSampler();
  gl.samplerParameteri(sample, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(sample, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.samplerParameteri(sample, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.samplerParameteri(sample, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.samplerParameterf(sample, gl.TEXTURE_MAX_LOD, 2.5);
  if (af)
    gl.samplerParameterf(
      sample,
      af.TEXTURE_MAX_ANISOTROPY_EXT,
      Math.min(4, gl.getParameter(af.MAX_TEXTURE_MAX_ANISOTROPY_EXT)),
    );
  gl.bindSampler(0, sample);
  return {
    draw: view.draw,
    dispose() {
      gl.deleteSampler(sample);
      view.dispose();
    },
  };
}
