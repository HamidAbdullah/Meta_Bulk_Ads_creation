(async () => {
    try {
      const res = await fetch("http://127.0.0.1:4040/api/tunnels");
  
      if (!res.ok) {
        throw new Error(`HTTP error! status: ${res.status}`);
      }
  
      const data = await res.json();
  
      const tunnels = data.tunnels || [];
      const httpsTunnel = tunnels.find(t => t.proto === "https");
  
      if (!httpsTunnel) {
        console.log("No ngrok tunnel found. Run: npx ngrok http 3000");
        process.exit(1);
      }
  
      const url = httpsTunnel.public_url;
  
      console.log("Ngrok URL:", url);
      console.log("Login:", url + "/login");
  
      const host = url.replace("https://", "");
  
      console.log("\nUpdate .env:");
      console.log(`FRONTEND_URL=${url}`);
      console.log(`CORS_ORIGIN=${url},http://localhost:3000`);
      console.log(`Meta/Firebase authorized domain: ${host}`);
  
    } catch (err) {
      console.error("Error:", err.message);
    }
  })();