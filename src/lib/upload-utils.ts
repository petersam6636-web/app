import * as Crypto from "expo-crypto";

export interface NativeUploadFile {
  uri: string;
  name: string;
  type?: string | null;
  size?: number | null;
}

export type UploadableFile = File | Blob | NativeUploadFile;

export function generateUploadId(): string {
  return Crypto.randomUUID();
}

function isNativeUploadFile(file: UploadableFile): file is NativeUploadFile {
  return (
    typeof file === "object" &&
    file !== null &&
    "uri" in file &&
    typeof file.uri === "string"
  );
}

export async function readUploadBody(
  file: UploadableFile
): Promise<ArrayBuffer | Blob | File> {
  if (isNativeUploadFile(file)) {
    const response = await fetch(file.uri);
    if (!response.ok) {
      throw new Error(`Unable to read "${file.name}".`);
    }
    return response.arrayBuffer();
  }

  return file;
}
