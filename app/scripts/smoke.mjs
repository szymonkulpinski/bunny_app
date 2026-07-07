import { pipeline } from '@huggingface/transformers';

const detector = await pipeline('object-detection', 'onnx-community/rfdetr_nano-ONNX', {
  dtype: 'q8',
});

const url = 'http://images.cocodataset.org/val2017/000000039769.jpg';

for (const percentage of [true, false]) {
  const out = await detector(url, { threshold: 0.45, percentage });
  console.log(`\n--- percentage: ${percentage} ---`);
  console.log(JSON.stringify(out, null, 2));
}
