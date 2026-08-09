const PRIVATE_ATTACHMENT_PATTERN = /\/api\/notebook\/attachments\/([^\s)"'<>]+)/g;
const PUBLIC_MEDIA_PATTERN = /\/media\/([^\s)"'<>]+)/g;

export function preparePublicMarkdown(markdown) {
  const attachments = new Set();
  const body = String(markdown || "").replace(PRIVATE_ATTACHMENT_PATTERN, (_match, encodedName) => {
    const fileName = decodeMediaFileName(encodedName);
    attachments.add(fileName);
    return `/media/${encodeURIComponent(fileName)}`;
  });
  return { body, attachments: [...attachments] };
}

export function publicMediaReferences(markdown) {
  return [...String(markdown || "").matchAll(PUBLIC_MEDIA_PATTERN)]
    .map((match) => decodeMediaFileName(match[1]));
}

function decodeMediaFileName(encodedName) {
  let fileName;
  try {
    fileName = decodeURIComponent(encodedName);
  } catch {
    throw new Error(`Invalid attachment URL: ${encodedName}`);
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]*\.(?:png|jpe?g|webp|gif)$/i.test(fileName)) {
    throw new Error(`Unsafe attachment file name: ${fileName}`);
  }
  return fileName;
}
