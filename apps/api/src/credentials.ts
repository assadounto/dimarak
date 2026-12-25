import {ServiceUnavailableException} from "@nestjs/common";
import {createCipheriv,createDecipheriv,randomBytes,hkdfSync} from "node:crypto";
function wrappingKey(purpose:string){
  // Domain-separated server-only key material. Reconnect after rotating the deployment secrets.
  const {PAYSTACK_WRAPPING_KEY,EMAILPAD_SERVICE_SECRET,VPSPAD_SERVICE_SECRET}=process.env;
  const material=PAYSTACK_WRAPPING_KEY||(EMAILPAD_SERVICE_SECRET&&VPSPAD_SERVICE_SECRET?JSON.stringify([EMAILPAD_SERVICE_SECRET,VPSPAD_SERVICE_SECRET]):"");
  if(material.length<32)throw new ServiceUnavailableException("Server encryption is not configured.");
  return Buffer.from(hkdfSync("sha256",material,"dimarak.apps",purpose,32));
}
export function seal(secret:string,purpose="payments/paystack/v1"){
  const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",wrappingKey(purpose),iv);
  return Buffer.concat([iv,cipher.update(secret,"utf8"),cipher.final(),cipher.getAuthTag()]).toString("base64");
}
export function open(value:string,purpose="payments/paystack/v1"){
  try{
    const bytes=Buffer.from(value,"base64"),cipher=createDecipheriv("aes-256-gcm",wrappingKey(purpose),bytes.subarray(0,12));
    cipher.setAuthTag(bytes.subarray(-16));
    return Buffer.concat([cipher.update(bytes.subarray(12,-16)),cipher.final()]).toString("utf8");
  }catch{throw new ServiceUnavailableException("Reconnect the service in settings.");}
}
