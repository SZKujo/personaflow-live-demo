"use strict";

const roleMediaPrefix = "role-media:";
const emptyRoleImage = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
const roleMediaURLs = new Map();
let roleMediaDatabase;

const openRoleMedia = () => roleMediaDatabase ??= new Promise((resolve,reject) => {
  const request = indexedDB.open("personaflow-role-media",1);
  request.onupgradeneeded = () => request.result.createObjectStore("files");
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

PF.saveRoleFiles = async files => {
  const database = await openRoleMedia();
  await new Promise((resolve,reject) => {
    const transaction = database.transaction("files","readwrite");
    const store = transaction.objectStore("files");
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
    for (const [id,file] of files) store.put(file,id);
  });
  for (const [id,file] of files) {
    const url = URL.createObjectURL(file);
    roleMediaURLs.set(id,Promise.resolve(url));
    if (file.type.startsWith("image/")) resolvedRoleImages.set(id,url);
  }
};

PF.roleMediaId = () => roleMediaPrefix + PF.uid();
PF.roleMediaURL = reference => {
  if (!roleMediaURLs.has(reference)) {
    roleMediaURLs.set(reference,openRoleMedia().then(database => new Promise((resolve,reject) => {
      const request = database.transaction("files").objectStore("files").get(reference);
      request.onsuccess = () => resolve(request.result ? URL.createObjectURL(request.result) : "");
      request.onerror = () => reject(request.error);
    })).catch(() => ""));
  }
  return roleMediaURLs.get(reference);
};

const resolvedRoleImages = new Map();
PF.roleImageURL = reference => {
  if (!reference) return emptyRoleImage;
  if (!reference.startsWith(roleMediaPrefix)) return reference;
  if (!resolvedRoleImages.has(reference)) {
    resolvedRoleImages.set(reference,emptyRoleImage);
    PF.roleMediaURL(reference).then(url => {
      if (!url) return;
      resolvedRoleImages.set(reference,url);
      PF.render();
    });
  }
  return resolvedRoleImages.get(reference);
};
