const endpoint = "https://emailpad.dimarak.com/v1/emails";
const body = JSON.stringify({
  from: "orders@shop.example",
  to: "customer@example.com",
  subject: "Receipt for order 1042",
  text: "Thanks for your order. Your receipt number is 1042.",
}, null, 2);

export const requests = {
  "cURL": `curl --include --request POST "${endpoint}" \\
  --header "Authorization: Bearer \${EMAILPAD_API_KEY:?Set EMAILPAD_API_KEY first}" \\
  --header "Content-Type: application/json" \\
  --header "Idempotency-Key: receipt-1042" \\
  --data '${body}'`,
  "Node.js": `// Run as an ES module with Node.js 18+
const key = process.env.EMAILPAD_API_KEY;
if (!key) throw new Error("Set EMAILPAD_API_KEY");

const message = ${body};
const response = await fetch("${endpoint}", {
  method: "POST",
  headers: {
    "Authorization": "Bearer " + key,
    "Content-Type": "application/json",
    "Idempotency-Key": "receipt-1042"
  },
  body: JSON.stringify(message),
  signal: AbortSignal.timeout(15000)
});
const result = await response.json();
if (!response.ok) throw new Error(JSON.stringify(result));
console.log(result);`,
  "Python": `import json
import os
from urllib.request import Request, urlopen
from urllib.error import HTTPError

message = ${body}
request = Request(
    "${endpoint}",
    data=json.dumps(message).encode(),
    headers={
        "Authorization": "Bearer " + os.environ["EMAILPAD_API_KEY"],
        "Content-Type": "application/json",
        "Idempotency-Key": "receipt-1042",
    },
    method="POST",
)
try:
    with urlopen(request, timeout=15) as response:
        print(json.load(response))
except HTTPError as error:
    print(error.code, error.read().decode())
    raise`,
};
