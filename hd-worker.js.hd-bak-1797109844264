// hd-worker.js — ESM (fix-hd-diagnostico)
import { parentPort, workerData } from 'worker_threads';
import sharp from 'sharp';

parentPort.on('message', async (msg) => {
  try {
    const inputBuffer = Buffer.from(msg.inputBuffer);
    const maxDimension = msg.maxDimension || workerData?.maxDimension || 1600;

    const metadata = await sharp(inputBuffer).metadata();
    const originalWidth = metadata.width || 0;
    const originalHeight = metadata.height || 0;

    const processed = await sharp(inputBuffer, {
      fastShrinkOnUpload: false,
      limitInputPixels: false
    })
      .rotate()
      .resize(maxDimension, maxDimension, {
        fit: 'inside',
        withoutEnlargement: false,
        kernel: 'lanczos3'
      })
      .sharpen({ sigma: 1.8, m1: 0, m2: 2.5, x1: 2, x2: 2 })
      .jpeg({
    quality: 96,
    mozjpeg: false,
    progressive: false,
    chromaSubsampling: '4:4:4'
  })
      .toBuffer({ resolveWithObject: true });

    parentPort.postMessage({
      image: processed.data,
      originalWidth,
      originalHeight,
      finalWidth: processed.info.width,
      finalHeight: processed.info.height
    });
  } catch (error) {
    parentPort.postMessage({ error: error.message || String(error) });
  }
});
