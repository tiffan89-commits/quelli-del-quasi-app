import {getStore as managedStore} from '@netlify/blobs';
import {getStore as localStore} from '../runtime/local-blobs.mjs';
import {cloudPreviewStore} from '../runtime/cloud-preview-store.mjs';
// Local storage is opt-in, set only by the autonomous runtime bootstrap.
export function getStore(options){
 if(process.env.SELFHOST_CLOUD_PREVIEW==='true')return cloudPreviewStore(options);
 return (process.env.SELFHOST_RUNTIME==='true'?localStore:managedStore)(options);
}
