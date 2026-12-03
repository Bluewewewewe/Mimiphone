import { createServer } from 'http';
import { parse } from 'url';
import next from 'next';

const hostname = '0.0.0.0'; // 绑定所有网络接口，允许外部访问

// 安全解析端口，确保不会出现 NaN
const parsedPort = parseInt(process.env.PORT || '5000', 10);
const port = Number.isNaN(parsedPort) ? 5000 : parsedPort;

// 检测是否为生产环境
const isProduction = process.env.NODE_ENV === 'production' || process.env.COZE_PROJECT_ENV === 'PROD';
const dev = !isProduction;

console.log('=== Server Configuration ===');
console.log(`Environment: ${dev ? 'development' : 'production'}`);
console.log(`NODE_ENV: ${process.env.NODE_ENV || 'not set'}`);
console.log(`COZE_PROJECT_ENV: ${process.env.COZE_PROJECT_ENV || 'not set'}`);
console.log(`Hostname: ${hostname}`);
console.log(`Port: ${port} (type: ${typeof port}, raw: ${process.env.PORT || 'not set'})`);
console.log(`SUPABASE_URL: ${process.env.SUPABASE_URL ? 'configured' : 'not set'}`);
console.log(`SUPABASE_SERVICE_ROLE_KEY: ${process.env.SUPABASE_SERVICE_ROLE_KEY ? 'configured' : 'not set'}`);
console.log(`SUPABASE_SECRET_KEY (fallback): ${process.env.SUPABASE_SECRET_KEY ? 'configured' : 'not set'}`);
console.log(`Current directory: ${process.cwd()}`);
console.log('===========================');

// 必需环境变量自检。这里不 process.exit —— 缺变量时让进程活着，
// 由 /api/ready 返回 503、由部署流水线的冒烟测试把它打红，
// 比直接起不来更容易定位问题（起不来只会看到一串重启日志）。
const REQUIRED_ENV = ['SUPABASE_URL', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY'];
const missingEnv = REQUIRED_ENV.filter((key) => !process.env[key]);
if (!process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.SUPABASE_SECRET_KEY) {
  missingEnv.push('SUPABASE_SERVICE_ROLE_KEY');
}
if (missingEnv.length > 0) {
  console.error(`[FATAL] 缺少必需环境变量: ${missingEnv.join(', ')}`);
  console.error('[FATAL] 服务会继续启动，但 /api/ready 将返回 503，相关功能不可用。');
} else {
  console.log('[env] 必需环境变量已全部配置');
}

// Create Next.js app - 在生产环境中明确指定 dir 参数
const app = next({ 
  dev, 
  hostname, 
  port,
  dir: './', // 明确指定项目根目录
});
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const server = createServer(async (req, res) => {
    try {
      const parsedUrl = parse(req.url!, true);
      await handle(req, res, parsedUrl);
    } catch (err) {
      console.error('Error occurred handling', req.url, err);
      res.statusCode = 500;
      res.end('Internal server error');
    }
  });
  
  server.once('error', err => {
    console.error('Server error:', err);
    process.exit(1);
  });
  
  server.listen(port, hostname, () => {
    console.log(
      `> Server listening at http://${hostname}:${port} as ${
        dev ? 'development' : process.env.COZE_PROJECT_ENV || 'production'
      }`,
    );
  });

  // 优雅关闭：Fly 每次部署替换机器、每次 autostop 都会发信号，
  // 没有这个处理的话在途请求会被硬切断，用户看到连接重置。
  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[shutdown] 收到 ${signal}，停止接收新连接…`);
    server.close(() => {
      console.log('[shutdown] 在途请求已排空，退出');
      process.exit(0);
    });
    // 兜底：8 秒还没排空就强制退出，别让平台等太久
    setTimeout(() => {
      console.error('[shutdown] 排空超时，强制退出');
      process.exit(1);
    }, 8000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}).catch(err => {
  console.error('Failed to prepare Next.js app:', err);
  process.exit(1);
});
