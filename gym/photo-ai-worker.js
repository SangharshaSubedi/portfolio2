// Separate worker: model code does not execute on the password vault page.
let pipelinePromise;
self.onmessage=async e=>{const {id,image,labels}=e.data;try{
 if(!pipelinePromise){pipelinePromise=(async()=>{const {pipeline,env}=await import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2');env.allowLocalModels=false;env.backends.onnx.wasm.numThreads=1;return pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{quantized:true})})();pipelinePromise.catch(()=>{pipelinePromise=null})}
 const classifier=await pipelinePromise;const results=await classifier(image,labels);self.postMessage({id,results})
 }catch(error){self.postMessage({id,error:'AI unavailable on this device.'})}};
