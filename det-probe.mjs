import { pipeline, env } from '@huggingface/transformers';
env.allowLocalModels = false;
const t0 = Date.now();
const detector = await pipeline('object-detection', 'Xenova/detr-resnet-50');
console.log('model loaded in', ((Date.now()-t0)/1000).toFixed(1), 's');
for (const f of process.argv.slice(2)) {
  const out = await detector(f, { threshold: 0.5 });
  const people = out.filter(o => o.label === 'person');
  console.log(`${f.split('/').pop()}: ${people.length} person, ${out.length} objects total`);
  console.log('   scores:', people.slice(0,8).map(p=>p.score.toFixed(2)).join(' '));
}
