const publicRpc = {
  "mainnet-beta": "https://api.mainnet-beta.solana.com",
  devnet: "https://api.devnet.solana.com",
};

export default async function handler(request, response) {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Method not allowed" });
  }

  const network = request.body?.network === "devnet" ? "devnet" : "mainnet-beta";
  const rpcRequest = request.body?.request;
  if (!rpcRequest?.method || !Array.isArray(rpcRequest.params)) return response.status(400).json({ error: "Invalid RPC request" });

  const target = network === "devnet" ? process.env.SOLANA_RPC_DEVNET || publicRpc.devnet : process.env.SOLANA_RPC_MAINNET || publicRpc["mainnet-beta"];
  try {
    const upstream = await fetch(target, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(rpcRequest),
    });
    const body = await upstream.text();
    response.setHeader("content-type", "application/json");
    return response.status(upstream.status).send(body);
  } catch (error) {
    return response.status(502).json({ error: `Upstream RPC unavailable: ${error.message}` });
  }
}
