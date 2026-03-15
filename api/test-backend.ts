export default function handler(req: any, res: any) {
  return res.status(200).json({ 
    status: "Vercel Functions are Working!", 
    path: req.url,
    time: new Date().toISOString() 
  });
}
