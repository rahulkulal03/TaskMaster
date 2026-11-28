const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const files = [
  "anatomy_abdomen_red_nobg.png",
  "body_back_red_1787114684664_nobg.png",
  "biceps_anatomy_standing_red_nobg.png", // using the full standing one!
  "anatomy_cardio_red_nobg.png",
  "anatomy_chest_red_nobg.png",
  "anatomy_forearms_red_nobg.png",
  "body_legs_red_1787114774287_nobg.png",
  "body_shoulder_red_1787115173890_tight_nobg.png",
  "anatomy_crossfit_red_nobg.png",
  "anatomy_home_workout_red_nobg.png",
  "anatomy_kegel_red_nobg.png",
  "anatomy_triceps_red_nobg.png",
  "yoga_seated_forward_bend_correct_final2.png"
];

async function processImage(filename) {
  const filepath = path.join("src/assets/images", filename);
  if (!fs.existsSync(filepath)) {
    console.log("Not found:", filename);
    return;
  }
  
  // Find opaque bounds
  const { data, info } = await sharp(filepath).raw().toBuffer({ resolveWithObject: true });
  let minX = info.width, maxX = 0, minY = info.height, maxY = 0;
  for (let y = 0; y < info.height; y++) {
    for (let x = 0; x < info.width; x++) {
      const idx = (y * info.width + x) * info.channels;
      if (data[idx+3] > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  
  if (minX > maxX) {
    console.log("Empty image:", filename);
    return;
  }
  
  const opaqueW = maxX - minX + 1;
  const opaqueH = maxY - minY + 1;
  
  // We want to fit it into a 1200x1200 canvas
  const canvasSize = 1200;
  // Let's decide scale. We want a bit of padding.
  const targetSize = 1100;
  const scale = Math.min(targetSize / opaqueW, targetSize / opaqueH);
  
  const newW = Math.round(opaqueW * scale);
  const newH = Math.round(opaqueH * scale);
  
  const extracted = await sharp(filepath)
    .extract({ left: minX, top: minY, width: opaqueW, height: opaqueH })
    .resize(newW, newH)
    .toBuffer();
    
  // For standing figures, they usually touch the bottom. 
  // Let's bottom-align them, or center them?
  // "yoga", "cardio", "kegel", "crossfit", "home" might be better centered.
  // Actually, centering them all is easiest.
  // Wait, the UI has `object-bottom`. If we bottom-align them in the 1200x1200 canvas, they will all sit nicely on the bottom of the card!
  
  const left = Math.floor((canvasSize - newW) / 2);
  const top = canvasSize - newH - 20; // 20px padding from bottom
  
  const finalImage = await sharp({
    create: {
      width: canvasSize,
      height: canvasSize,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 0 }
    }
  })
  .composite([
    { input: extracted, left, top }
  ])
  .png({ compressionLevel: 9 })
  .toBuffer();
  
  const outPath = path.join("src/assets/images", "std_" + filename);
  fs.writeFileSync(outPath, finalImage);
  console.log("Standardized:", filename, "->", outPath);
}

async function run() {
  for (const f of files) {
    await processImage(f);
  }
}
run();
