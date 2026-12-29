# LanDrop examples

在 `chronospp-apps/landrop` 目录启动服务：

```bash
chpp run landrop.chpp
# 或
chpp cbe landrop.chpp -o landrop.exe
./landrop.exe
```

打开 <http://localhost:8792>，把 `examples/sample.txt` 拖进页面，点击“开始上传”；上传完成后会出现在“已接收文件”里，并显示 SHA-256 已校验。

用 curl 直接体验分片 API（以 Node 生成哈希和分片为例）：

```bash
node -e '
const fs=require("fs"), crypto=require("crypto");
const buf=fs.readFileSync("examples/sample.txt");
const base="http://localhost:8792";
(async()=>{
  const init=await (await fetch(base+"/api/upload/init",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:"sample.txt",size:buf.length,sha256:crypto.createHash("sha256").update(buf).digest("hex"),chunk_size:262144})})).json();
  let last;
  for(let i=0;i<init.total_chunks;i++){
    const s=buf.subarray(i*init.chunk_size,Math.min(buf.length,(i+1)*init.chunk_size));
    last=await (await fetch(base+"/api/upload/chunk",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:init.id,index:i,data:s.toString("base64")})})).json();
  }
  console.log(JSON.stringify(last,null,2));
})();
'
```
