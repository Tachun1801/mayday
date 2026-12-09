// Public response codes: the "merged" table in the Sheet tab `3. response code` (columns G-L, 1000 / 99xx / 10xx).
// Services keep throwing the detailed internal codes (2001, 3106, 4001, ...) so logs and tests stay precise; the HTTP
// boundary translates them once, here. The grouping below is the Sheet's own "Mã code đã gộp" column.
const GROUPS = {
  9992: [3007, 4001, 4008, 4101, 4103, 4104, 6005, 7001, 7002, 7003, 8103, 9102], // Object is not existed
  9993: [3004, 3005], // Code verify is incorrect
  9994: [4002, 5001], // No data or end of list data
  9995: [3008, 3009], // User is not validated
  9996: [3006, 4102], // User existed
  9998: [3001, 3002, 3003], // Token is invalid
  9999: [9001, 9002, 9901, 9903], // Exception error
  1001: [9902], // Can not connect to DB
  1002: [2001, 4006, 4007, 5005, 6001, 7004, 7005, 8001, 8002, 8101, 8102, 9101], // Parameter is not enough
  1003: [2002, 2007, 6002], // Parameter type is invalid
  1004: [2003, 2004, 2005, 2006, 4004, 4009, 5003, 5004, 7006, 7007, 9003], // Parameter value is invalid
  1006: [6003], // File size is too big
  1007: [6007], // Upload file failed
  1008: [6004], // Maximum number of images
  1009: [3101, 3102, 3103, 3104, 3105, 3106], // Not access
  1010: [4003, 4005, 4105, 5002, 6006, 8003], // Action has been done previously
};

const PUBLIC_CODE = new Map([['1000', '1000']]);
for (const [publicCode, internal] of Object.entries(GROUPS)) {
  for (const code of internal) PUBLIC_CODE.set(String(code), publicCode);
}

// Codes with no internal source: 9997 Method is invalid, 1005 Unknown error (also the fallback for unmapped codes).
function publicCode(code) {
  return PUBLIC_CODE.get(String(code)) ?? '1005';
}

module.exports = { publicCode, PUBLIC_CODE };
