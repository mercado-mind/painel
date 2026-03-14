20:19:59.374 Running build in Washington, D.C., USA (East) – iad1
20:19:59.375 Build machine configuration: 2 cores, 8 GB
20:19:59.508 Cloning github.com/mercado-mind/painel (Branch: homologacao, Commit: ad096df)
20:20:01.144 Cloning completed: 1.636s
20:20:01.257 Restored build cache from previous deployment (35QjsHcJPxz76cegfRwgxRjPRJeP)
20:20:01.593 Running "vercel build"
20:20:02.258 Vercel CLI 50.32.4
20:20:02.399 WARNING! Due to `builds` existing in your configuration file, the Build and Development Settings defined in your Project Settings will not apply. Learn More: https://vercel.link/unused-build-settings
20:20:03.106 Installing dependencies...
20:20:04.445 
20:20:04.446 up to date in 1s
20:20:04.446 
20:20:04.447 86 packages are looking for funding
20:20:04.448   run `npm fund` for details
20:20:04.482 Running "npm run build"
20:20:04.581 
20:20:04.582 > vite_react_shadcn_ts@0.0.0 build
20:20:04.582 > vite build
20:20:04.582 
20:20:04.976 [36mvite v5.4.19 [32mbuilding for production...[36m[39m
20:20:05.037 transforming...
20:20:05.354 Browserslist: browsers data (caniuse-lite) is 9 months old. Please run:
20:20:05.355   npx update-browserslist-db@latest
20:20:05.356   Why you should do it regularly: https://github.com/browserslist/update-db#readme
20:20:16.216 [32m✓[39m 3567 modules transformed.
20:20:16.826 rendering chunks...
20:20:17.491 [1m[33m[plugin:vite:reporter][39m[22m [33m[plugin vite:reporter] 
20:20:17.492 (!) /vercel/path0/src/lib/api.ts is dynamically imported by /vercel/path0/src/components/BulkPricingUpload.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateGeneralTaskDialog.tsx, /vercel/path0/src/components/CreateMarketResearchDialog.tsx, /vercel/path0/src/components/CreateTaskDialog.tsx, /vercel/path0/src/components/MarketResearchDetails.tsx, /vercel/path0/src/components/MarketResearchTab.tsx, /vercel/path0/src/hooks/useDashboardCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/PlanEditor.tsx but also statically imported by /vercel/path0/src/components/AnunciosPromocoes.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/GlobalAnnouncements.tsx, /vercel/path0/src/components/PlanReportDialog.tsx, /vercel/path0/src/hooks/useMLAccounts.tsx, /vercel/path0/src/hooks/useMe.tsx, /vercel/path0/src/hooks/useMetricsCache.tsx, /vercel/path0/src/hooks/usePricingCache.tsx, /vercel/path0/src/hooks/useQualityCache.tsx, /vercel/path0/src/hooks/useRobotAlertsCache.tsx, /vercel/path0/src/hooks/useScoresCache.tsx, /vercel/path0/src/hooks/useSyncStatus.tsx, /vercel/path0/src/pages/Admin.tsx, /vercel/path0/src/pages/AdminAnnouncements.tsx, /vercel/path0/src/pages/AdminDashboard.tsx, /vercel/path0/src/pages/Checkout.tsx, /vercel/path0/src/pages/ClientePricing.tsx, /vercel/path0/src/pages/Index.tsx, /vercel/path0/src/pages/Log.tsx, /vercel/path0/src/pages/PlanEditor.tsx, /vercel/path0/src/pages/PlanStructure.tsx, /vercel/path0/src/pages/PlanosAcao.tsx, /vercel/path0/src/pages/Settings.tsx, /vercel/path0/src/pages/TemplateEditor.tsx, /vercel/path0/src/pages/Templates.tsx, /vercel/path0/src/services/metricsService.ts, dynamic import will not move module into another chunk.
20:20:17.492 [39m
20:20:17.560 computing gzip size...
20:20:17.613 [2mdist/[22m[32mindex.html                 [39m[1m[2m    1.37 kB[22m[1m[22m[2m │ gzip:   0.54 kB[22m
20:20:17.614 [2mdist/[22m[2massets/[22m[35mindex-CZuvEoN2.css  [39m[1m[2m  102.12 kB[22m[1m[22m[2m │ gzip:  16.94 kB[22m
20:20:17.614 [2mdist/[22m[2massets/[22m[36mutils-BeKxgCCE.js   [39m[1m[2m   20.63 kB[22m[1m[22m[2m │ gzip:   5.81 kB[22m
20:20:17.615 [2mdist/[22m[2massets/[22m[36mui-BwZe6MCr.js      [39m[1m[2m  102.15 kB[22m[1m[22m[2m │ gzip:  30.92 kB[22m
20:20:17.615 [2mdist/[22m[2massets/[22m[36mvendor-vakWOJff.js  [39m[1m[2m  346.55 kB[22m[1m[22m[2m │ gzip: 108.10 kB[22m
20:20:17.615 [2mdist/[22m[2massets/[22m[36mindex-D0A1Ksli.js   [39m[1m[33m1,986.96 kB[39m[22m[2m │ gzip: 482.20 kB[22m
20:20:17.615 [32m✓ built in 12.61s[39m
20:20:17.615 [33m
20:20:17.615 (!) Some chunks are larger than 1000 kB after minification. Consider:
20:20:17.616 - Using dynamic import() to code-split the application
20:20:17.616 - Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
20:20:17.616 - Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.[39m
20:20:17.721 Installing dependencies...
20:20:18.142 
20:20:18.143 up to date in 362ms
20:20:18.143 
20:20:18.144 28 packages are looking for funding
20:20:18.144   run `npm fund` for details
20:20:18.363 Using TypeScript 5.9.3 (local user-provided)
20:20:27.998 Build Completed in /vercel/output [25s]
20:20:28.264 Deploying outputs...
20:20:33.717 Deployment completed
20:20:34.763 Creating build cache...


## novos logs

20:33:51.149 Running build in Washington, D.C., USA (East) – iad1
20:33:51.149 Build machine configuration: 2 cores, 8 GB
20:33:51.267 Cloning github.com/mercado-mind/painel (Branch: homologacao, Commit: 4463002)
20:33:51.268 Previous build caches not available.
20:33:52.713 Cloning completed: 1.445s
20:33:53.220 Running "vercel build"
20:33:53.839 Vercel CLI 50.32.4
20:33:54.458 Installing dependencies...
20:34:12.517 
20:34:12.518 added 555 packages in 18s
20:34:12.519 
20:34:12.520 107 packages are looking for funding
20:34:12.520   run `npm fund` for details
20:34:12.597 Running "npm run build"
20:34:12.698 
20:34:12.699 > vite_react_shadcn_ts@0.0.0 build
20:34:12.700 > vite build
20:34:12.700 
20:34:13.122 [36mvite v5.4.19 [32mbuilding for production...[36m[39m
20:34:13.176 transforming...
20:34:13.422 Browserslist: browsers data (caniuse-lite) is 9 months old. Please run:
20:34:13.423   npx update-browserslist-db@latest
20:34:13.424   Why you should do it regularly: https://github.com/browserslist/update-db#readme
20:34:24.571 [32m✓[39m 3567 modules transformed.
20:34:25.211 rendering chunks...
20:34:25.790 [1m[33m[plugin:vite:reporter][39m[22m [33m[plugin vite:reporter] 
20:34:25.791 (!) /vercel/path0/src/lib/api.ts is dynamically imported by /vercel/path0/src/components/BulkPricingUpload.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateGeneralTaskDialog.tsx, /vercel/path0/src/components/CreateMarketResearchDialog.tsx, /vercel/path0/src/components/CreateTaskDialog.tsx, /vercel/path0/src/components/MarketResearchDetails.tsx, /vercel/path0/src/components/MarketResearchTab.tsx, /vercel/path0/src/hooks/useDashboardCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/PlanEditor.tsx but also statically imported by /vercel/path0/src/components/AnunciosPromocoes.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/GlobalAnnouncements.tsx, /vercel/path0/src/components/PlanReportDialog.tsx, /vercel/path0/src/hooks/useMLAccounts.tsx, /vercel/path0/src/hooks/useMe.tsx, /vercel/path0/src/hooks/useMetricsCache.tsx, /vercel/path0/src/hooks/usePricingCache.tsx, /vercel/path0/src/hooks/useQualityCache.tsx, /vercel/path0/src/hooks/useRobotAlertsCache.tsx, /vercel/path0/src/hooks/useScoresCache.tsx, /vercel/path0/src/hooks/useSyncStatus.tsx, /vercel/path0/src/pages/Admin.tsx, /vercel/path0/src/pages/AdminAnnouncements.tsx, /vercel/path0/src/pages/AdminDashboard.tsx, /vercel/path0/src/pages/Checkout.tsx, /vercel/path0/src/pages/ClientePricing.tsx, /vercel/path0/src/pages/Index.tsx, /vercel/path0/src/pages/Log.tsx, /vercel/path0/src/pages/PlanEditor.tsx, /vercel/path0/src/pages/PlanStructure.tsx, /vercel/path0/src/pages/PlanosAcao.tsx, /vercel/path0/src/pages/Settings.tsx, /vercel/path0/src/pages/TemplateEditor.tsx, /vercel/path0/src/pages/Templates.tsx, /vercel/path0/src/services/metricsService.ts, dynamic import will not move module into another chunk.
20:34:25.792 [39m
20:34:25.855 computing gzip size...
20:34:26.393 [2mdist/[22m[32mindex.html                 [39m[1m[2m    1.37 kB[22m[1m[22m[2m │ gzip:   0.54 kB[22m
20:34:26.394 [2mdist/[22m[2massets/[22m[35mindex-CZuvEoN2.css  [39m[1m[2m  102.12 kB[22m[1m[22m[2m │ gzip:  16.94 kB[22m
20:34:26.394 [2mdist/[22m[2massets/[22m[36mutils-BeKxgCCE.js   [39m[1m[2m   20.63 kB[22m[1m[22m[2m │ gzip:   5.81 kB[22m
20:34:26.395 [2mdist/[22m[2massets/[22m[36mui-BwZe6MCr.js      [39m[1m[2m  102.15 kB[22m[1m[22m[2m │ gzip:  30.92 kB[22m
20:34:26.395 [2mdist/[22m[2massets/[22m[36mvendor-vakWOJff.js  [39m[1m[2m  346.55 kB[22m[1m[22m[2m │ gzip: 108.10 kB[22m
20:34:26.396 [2mdist/[22m[2massets/[22m[36mindex-D0A1Ksli.js   [39m[1m[33m1,986.96 kB[39m[22m[2m │ gzip: 482.20 kB[22m
20:34:26.396 [32m✓ built in 13.25s[39m
20:34:26.397 [33m
20:34:26.397 (!) Some chunks are larger than 1000 kB after minification. Consider:
20:34:26.397 - Using dynamic import() to code-split the application
20:34:26.398 - Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
20:34:26.398 - Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.[39m
20:34:26.545 Build Completed in /vercel/output [32s]
20:34:27.324 Deploying outputs...
20:34:28.975 Deployment completed
20:34:30.080 Creating build cache...
20:34:43.907 Created build cache: 14s
20:34:43.907 Uploading build cache [87.71 MB]
20:34:45.140 Build cache uploaded: 1.233s