addEventListener('fetch', event => {
  event.respondWith(handleRequest(event.request))
})

async function handleRequest(request) {
  const alchemy_url = "https://polygon-mainnet.g.alchemy.com/v2/2YZMevwVFgAU3UMb4QRyJ";
  const newRequest = new Request(alchemy_url, {
    method: 'POST',
    body: request.body,
    headers: { 'Content-Type': 'application/json' }
  });
  return fetch(newRequest);
}
