// @ts-nocheck
import { parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import * as ort from 'onnxruntime-node';

async function enhanceImage(inputBuffer, maxDimension) {
  const modelPath = path.join(
    process.cwd(),
    'models',
    'model.onnx'
  );
  const session = await ort.InferenceSession.create(modelPath, {
    executionProviders: ['cpu'],
    intraOpNumThreads: Math.max(1, Math.min(2, os.cpus().length)),
    graphOptimizationLevel: 'all'
  });

  try {
    const { data, info } = await sharp(inputBuffer)
      .rotate()
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const originalWidth = info.width;
    const originalHeight = info.height;
    const targetLongSide = Math.max(
      maxDimension,
      originalWidth,
      originalHeight
    );
    const modelInputLongSide = Math.ceil(targetLongSide / 4);
    const inputScale = modelInputLongSide /
      Math.max(originalWidth, originalHeight);
    const width = Math.max(1, Math.round(originalWidth * inputScale));
    const height = Math.max(1, Math.round(originalHeight * inputScale));
    const modelInput = width === originalWidth && height === originalHeight
      ? data
      : await sharp(data, {
          raw: {
            width: originalWidth,
            height: originalHeight,
            channels: info.channels
          }
        })
          .resize(width, height, {
            fit: 'fill',
            kernel: sharp.kernel.lanczos3
          })
          .raw()
          .toBuffer();
    const outputWidth = width * 4;
    const outputHeight = height * 4;
    const outputBuffer = Buffer.allocUnsafe(outputWidth * outputHeight * 3);
    const tileSize = 256;
    const overlap = 16;
    const inputName = session.inputNames[0];
    const outputName = session.outputNames[0];

    for (let top = 0; top < height; top += tileSize) {
      const coreHeight = Math.min(tileSize, height - top);

      for (let left = 0; left < width; left += tileSize) {
        const coreWidth = Math.min(tileSize, width - left);
        const tileLeft = Math.max(0, left - overlap);
        const tileTop = Math.max(0, top - overlap);
        const tileRight = Math.min(width, left + coreWidth + overlap);
        const tileBottom = Math.min(height, top + coreHeight + overlap);
        const tileWidth = tileRight - tileLeft;
        const tileHeight = tileBottom - tileTop;
        const tileData = await sharp(modelInput, {
          raw: { width, height, channels: 3 }
        })
          .extract({
            left: tileLeft,
            top: tileTop,
            width: tileWidth,
            height: tileHeight
          })
          .raw()
          .toBuffer();
        const planeSize = tileWidth * tileHeight;
        const chw = new Float32Array(planeSize * 3);

        for (let i = 0; i < planeSize; i++) {
          const pixel = i * 3;
          chw[i] = tileData[pixel] / 255;
          chw[planeSize + i] = tileData[pixel + 1] / 255;
          chw[planeSize * 2 + i] = tileData[pixel + 2] / 255;
        }

        const result = await session.run({
          [inputName]: new ort.Tensor(
            'float32',
            chw,
            [1, 3, tileHeight, tileWidth]
          )
        });
        const output = result[outputName];

        if (
          !output ||
          output.dims?.[3] !== tileWidth * 4 ||
          output.dims?.[2] !== tileHeight * 4
        ) {
          throw new Error(
            `El modelo HD devolvió dimensiones inesperadas: ${
              output?.dims?.[3]
            }x${output?.dims?.[2]} para un bloque de ${tileWidth}x${tileHeight}.`
          );
        }

        const pixels = output.dims[2] * output.dims[3];
        const rgb = Buffer.allocUnsafe(pixels * 3);

        for (let i = 0; i < pixels; i++) {
          rgb[i * 3] = Math.max(
            0,
            Math.min(255, Math.round(output.data[i] * 255))
          );
          rgb[i * 3 + 1] = Math.max(
            0,
            Math.min(255, Math.round(output.data[pixels + i] * 255))
          );
          rgb[i * 3 + 2] = Math.max(
            0,
            Math.min(255, Math.round(output.data[pixels * 2 + i] * 255))
          );
        }

        const cropLeft = (left - tileLeft) * 4;
        const cropTop = (top - tileTop) * 4;
        const cropWidth = coreWidth * 4;
        const cropHeight = coreHeight * 4;
        const targetLeft = left * 4;
        const targetTop = top * 4;
        const { data: tile, info: tileInfo } = await sharp(rgb, {
          raw: {
            width: output.dims[3],
            height: output.dims[2],
            channels: 3
          }
        })
          .extract({
            left: cropLeft,
            top: cropTop,
            width: cropWidth,
            height: cropHeight
          })
          .raw()
          .toBuffer({ resolveWithObject: true });

        if (tileInfo.channels !== 3) {
          throw new Error('El modelo HD generó una salida de imagen inválida.');
        }

        for (let row = 0; row < cropHeight; row++) {
          const sourceStart = row * cropWidth * 3;
          const targetStart =
            ((targetTop + row) * outputWidth + targetLeft) * 3;
          tile.copy(
            outputBuffer,
            targetStart,
            sourceStart,
            sourceStart + cropWidth * 3
          );
        }
      }
    }

    const finalLongSide = Math.max(
      maxDimension,
      originalWidth,
      originalHeight
    );
    const { data: image, info: finalInfo } = await sharp(outputBuffer, {
      raw: {
        width: outputWidth,
        height: outputHeight,
        channels: 3
      }
    })
      .resize({
        width: finalLongSide,
        height: finalLongSide,
        fit: 'inside',
        kernel: sharp.kernel.lanczos3
      })
      .jpeg({
        quality: 95,
        chromaSubsampling: '4:4:4'
      })
      .toBuffer({ resolveWithObject: true });

    return {
      image,
      originalWidth,
      originalHeight,
      finalWidth: finalInfo.width,
      finalHeight: finalInfo.height
    };
  } finally {
    await session.release();
  }
}

parentPort.once('message', async ({ inputBuffer }) => {
  try {
    const result = await enhanceImage(
      Buffer.from(inputBuffer),
      workerData.maxDimension
    );
    const transferableImage = Uint8Array.from(result.image);

    parentPort.postMessage(
      {
        ...result,
        image: transferableImage.buffer
      },
      [transferableImage.buffer]
    );
  } catch (error) {
    parentPort.postMessage({
      error: error instanceof Error ? error.message : String(error)
    });
  }

  parentPort.close();
});
