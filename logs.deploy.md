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

## novos erros

20:41:03.938 Running build in Washington, D.C., USA (East) – iad1
20:41:03.939 Build machine configuration: 2 cores, 8 GB
20:41:04.121 Cloning github.com/mercado-mind/painel (Branch: homologacao, Commit: a6fff94)
20:41:05.781 Cloning completed: 1.658s
20:41:05.916 Restored build cache from previous deployment (9Y2igmsCKyZKhnYFfvhKmBsbuG4N)
20:41:06.220 Running "vercel build"
20:41:06.949 Vercel CLI 50.32.4
20:41:07.693 Installing dependencies...
20:41:14.782 
20:41:14.784 up to date in 7s
20:41:14.784 
20:41:14.785 107 packages are looking for funding
20:41:14.785   run `npm fund` for details
20:41:14.822 Running "npm run build"
20:41:14.919 
20:41:14.920 > vite_react_shadcn_ts@0.0.0 build
20:41:14.920 > vite build
20:41:14.921 
20:41:15.333 [36mvite v5.4.19 [32mbuilding for production...[36m[39m
20:41:15.386 transforming...
20:41:15.682 Browserslist: browsers data (caniuse-lite) is 9 months old. Please run:
20:41:15.682   npx update-browserslist-db@latest
20:41:15.682   Why you should do it regularly: https://github.com/browserslist/update-db#readme
20:41:26.605 [32m✓[39m 3567 modules transformed.
20:41:27.211 rendering chunks...
20:41:27.805 [1m[33m[plugin:vite:reporter][39m[22m [33m[plugin vite:reporter] 
20:41:27.806 (!) /vercel/path0/src/lib/api.ts is dynamically imported by /vercel/path0/src/components/BulkPricingUpload.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateGeneralTaskDialog.tsx, /vercel/path0/src/components/CreateMarketResearchDialog.tsx, /vercel/path0/src/components/CreateTaskDialog.tsx, /vercel/path0/src/components/MarketResearchDetails.tsx, /vercel/path0/src/components/MarketResearchTab.tsx, /vercel/path0/src/hooks/useDashboardCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/PlanEditor.tsx but also statically imported by /vercel/path0/src/components/AnunciosPromocoes.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/GlobalAnnouncements.tsx, /vercel/path0/src/components/PlanReportDialog.tsx, /vercel/path0/src/hooks/useMLAccounts.tsx, /vercel/path0/src/hooks/useMe.tsx, /vercel/path0/src/hooks/useMetricsCache.tsx, /vercel/path0/src/hooks/usePricingCache.tsx, /vercel/path0/src/hooks/useQualityCache.tsx, /vercel/path0/src/hooks/useRobotAlertsCache.tsx, /vercel/path0/src/hooks/useScoresCache.tsx, /vercel/path0/src/hooks/useSyncStatus.tsx, /vercel/path0/src/pages/Admin.tsx, /vercel/path0/src/pages/AdminAnnouncements.tsx, /vercel/path0/src/pages/AdminDashboard.tsx, /vercel/path0/src/pages/Checkout.tsx, /vercel/path0/src/pages/ClientePricing.tsx, /vercel/path0/src/pages/Index.tsx, /vercel/path0/src/pages/Log.tsx, /vercel/path0/src/pages/PlanEditor.tsx, /vercel/path0/src/pages/PlanStructure.tsx, /vercel/path0/src/pages/PlanosAcao.tsx, /vercel/path0/src/pages/Settings.tsx, /vercel/path0/src/pages/TemplateEditor.tsx, /vercel/path0/src/pages/Templates.tsx, /vercel/path0/src/services/metricsService.ts, dynamic import will not move module into another chunk.
20:41:27.806 [39m
20:41:27.873 computing gzip size...
20:41:27.925 [2mdist/[22m[32mindex.html                 [39m[1m[2m    1.37 kB[22m[1m[22m[2m │ gzip:   0.54 kB[22m
20:41:27.926 [2mdist/[22m[2massets/[22m[35mindex-CZuvEoN2.css  [39m[1m[2m  102.12 kB[22m[1m[22m[2m │ gzip:  16.94 kB[22m
20:41:27.926 [2mdist/[22m[2massets/[22m[36mutils-BeKxgCCE.js   [39m[1m[2m   20.63 kB[22m[1m[22m[2m │ gzip:   5.81 kB[22m
20:41:27.926 [2mdist/[22m[2massets/[22m[36mui-BwZe6MCr.js      [39m[1m[2m  102.15 kB[22m[1m[22m[2m │ gzip:  30.92 kB[22m
20:41:27.927 [2mdist/[22m[2massets/[22m[36mvendor-vakWOJff.js  [39m[1m[2m  346.55 kB[22m[1m[22m[2m │ gzip: 108.10 kB[22m
20:41:27.933 [2mdist/[22m[2massets/[22m[36mindex-D0A1Ksli.js   [39m[1m[33m1,986.96 kB[39m[22m[2m │ gzip: 482.20 kB[22m
20:41:27.933 [32m✓ built in 12.57s[39m
20:41:27.934 [33m
20:41:27.934 (!) Some chunks are larger than 1000 kB after minification. Consider:
20:41:27.934 - Using dynamic import() to code-split the application
20:41:27.935 - Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
20:41:27.935 - Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.[39m
20:41:28.311 Using TypeScript 5.8.3 (local user-provided)
20:41:30.322 api/index.ts(1,17): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../server/src/index.js'?
20:41:30.323 
20:41:32.676 server/src/routes/supportRoutes.ts(4,20): error TS2307: Cannot find module 'multer' or its corresponding type declarations.
20:41:32.677 
20:41:32.765 server/src/middlewares/uploadMiddleware.ts(1,20): error TS2307: Cannot find module 'multer' or its corresponding type declarations.
20:41:32.765 
20:41:32.939 server/src/controllers/supportController.ts(17,32): error TS2339: Property 'files' does not exist on type 'AuthenticatedRequest'.
20:41:32.940 
20:41:33.031 server/src/controllers/clickupController.ts(57,32): error TS2339: Property 'files' does not exist on type 'AuthenticatedRequest'.
20:41:33.032 server/src/controllers/clickupController.ts(174,32): error TS2339: Property 'files' does not exist on type 'AuthenticatedRequest'.
20:41:33.032 server/src/controllers/clickupController.ts(230,32): error TS2339: Property 'files' does not exist on type 'AuthenticatedRequest'.
20:41:33.033 
20:41:33.310 server/src/controllers/authController.ts(431,56): error TS2339: Property 'email' does not exist on type 'never'.
20:41:33.310 server/src/controllers/authController.ts(539,50): error TS2339: Property 'email' does not exist on type 'never'.
20:41:33.311 
20:41:33.468 server/src/controllers/mlListingController.ts(62,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:41:33.470 server/src/controllers/mlListingController.ts(97,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:41:33.471 server/src/controllers/mlListingController.ts(192,57): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../services/mlPriceService.js'?
20:41:33.471 server/src/controllers/mlListingController.ts(239,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:41:33.471 server/src/controllers/mlListingController.ts(354,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:41:33.472 
20:41:33.625 server/src/controllers/mlAccountController.ts(71,91): error TS2339: Property 'id' does not exist on type 'never'.
20:41:33.626 
20:41:33.663 server/src/controllers/mlMetricsController.ts(18,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:41:33.663 server/src/controllers/mlMetricsController.ts(88,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:41:33.663 
20:41:34.079 server/src/services/mlPriceService.ts(439,55): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean './mlListingService.js'?
20:41:34.080 
20:41:34.735 server/src/services/mlListingService.ts(538,57): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean './mlPriceService.js'?
20:41:34.737 
20:41:37.494 Build Completed in /vercel/output [30s]
20:41:37.753 Deploying outputs...]]


## novos erros pt2

20:50:18.925 Running build in Washington, D.C., USA (East) – iad1
20:50:18.926 Build machine configuration: 2 cores, 8 GB
20:50:19.058 Cloning github.com/mercado-mind/painel (Branch: homologacao, Commit: ed41553)
20:50:20.687 Cloning completed: 1.629s
20:50:20.830 Restored build cache from previous deployment (6CesWTTvyD6dFmTHe54vaMbU3TFc)
20:50:21.364 Running "vercel build"
20:50:22.040 Vercel CLI 50.32.4
20:50:22.782 Installing dependencies...
20:50:31.084 npm warn deprecated multer@1.4.5-lts.2: Multer 1.x is impacted by a number of vulnerabilities, which have been patched in 2.x. You should upgrade to the latest 2.x version.
20:50:31.358 
20:50:31.359 added 18 packages in 8s
20:50:31.360 
20:50:31.361 108 packages are looking for funding
20:50:31.362   run `npm fund` for details
20:50:31.398 Running "npm run build"
20:50:31.495 
20:50:31.496 > vite_react_shadcn_ts@0.0.0 build
20:50:31.496 > vite build
20:50:31.496 
20:50:32.019 [36mvite v5.4.19 [32mbuilding for production...[36m[39m
20:50:32.073 transforming...
20:50:32.375 Browserslist: browsers data (caniuse-lite) is 9 months old. Please run:
20:50:32.376   npx update-browserslist-db@latest
20:50:32.376   Why you should do it regularly: https://github.com/browserslist/update-db#readme
20:50:43.285 [32m✓[39m 3567 modules transformed.
20:50:43.862 rendering chunks...
20:50:44.491 [1m[33m[plugin:vite:reporter][39m[22m [33m[plugin vite:reporter] 
20:50:44.492 (!) /vercel/path0/src/lib/api.ts is dynamically imported by /vercel/path0/src/components/BulkPricingUpload.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateGeneralTaskDialog.tsx, /vercel/path0/src/components/CreateMarketResearchDialog.tsx, /vercel/path0/src/components/CreateTaskDialog.tsx, /vercel/path0/src/components/MarketResearchDetails.tsx, /vercel/path0/src/components/MarketResearchTab.tsx, /vercel/path0/src/hooks/useDashboardCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/PlanEditor.tsx but also statically imported by /vercel/path0/src/components/AnunciosPromocoes.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/GlobalAnnouncements.tsx, /vercel/path0/src/components/PlanReportDialog.tsx, /vercel/path0/src/hooks/useMLAccounts.tsx, /vercel/path0/src/hooks/useMe.tsx, /vercel/path0/src/hooks/useMetricsCache.tsx, /vercel/path0/src/hooks/usePricingCache.tsx, /vercel/path0/src/hooks/useQualityCache.tsx, /vercel/path0/src/hooks/useRobotAlertsCache.tsx, /vercel/path0/src/hooks/useScoresCache.tsx, /vercel/path0/src/hooks/useSyncStatus.tsx, /vercel/path0/src/pages/Admin.tsx, /vercel/path0/src/pages/AdminAnnouncements.tsx, /vercel/path0/src/pages/AdminDashboard.tsx, /vercel/path0/src/pages/Checkout.tsx, /vercel/path0/src/pages/ClientePricing.tsx, /vercel/path0/src/pages/Index.tsx, /vercel/path0/src/pages/Log.tsx, /vercel/path0/src/pages/PlanEditor.tsx, /vercel/path0/src/pages/PlanStructure.tsx, /vercel/path0/src/pages/PlanosAcao.tsx, /vercel/path0/src/pages/Settings.tsx, /vercel/path0/src/pages/TemplateEditor.tsx, /vercel/path0/src/pages/Templates.tsx, /vercel/path0/src/services/metricsService.ts, dynamic import will not move module into another chunk.
20:50:44.494 [39m
20:50:44.560 computing gzip size...
20:50:44.611 [2mdist/[22m[32mindex.html                 [39m[1m[2m    1.37 kB[22m[1m[22m[2m │ gzip:   0.54 kB[22m
20:50:44.612 [2mdist/[22m[2massets/[22m[35mindex-CZuvEoN2.css  [39m[1m[2m  102.12 kB[22m[1m[22m[2m │ gzip:  16.94 kB[22m
20:50:44.612 [2mdist/[22m[2massets/[22m[36mutils-BeKxgCCE.js   [39m[1m[2m   20.63 kB[22m[1m[22m[2m │ gzip:   5.81 kB[22m
20:50:44.613 [2mdist/[22m[2massets/[22m[36mui-BwZe6MCr.js      [39m[1m[2m  102.15 kB[22m[1m[22m[2m │ gzip:  30.92 kB[22m
20:50:44.613 [2mdist/[22m[2massets/[22m[36mvendor-vakWOJff.js  [39m[1m[2m  346.55 kB[22m[1m[22m[2m │ gzip: 108.10 kB[22m
20:50:44.613 [2mdist/[22m[2massets/[22m[36mindex-D0A1Ksli.js   [39m[1m[33m1,986.96 kB[39m[22m[2m │ gzip: 482.20 kB[22m
20:50:44.614 [32m✓ built in 12.57s[39m
20:50:44.616 [33m
20:50:44.616 (!) Some chunks are larger than 1000 kB after minification. Consider:
20:50:44.616 - Using dynamic import() to code-split the application
20:50:44.616 - Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
20:50:44.617 - Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.[39m
20:50:44.945 Using TypeScript 5.8.3 (local user-provided)
20:50:49.535 server/src/controllers/mlListingController.ts(62,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:50:49.536 server/src/controllers/mlListingController.ts(97,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:50:49.536 server/src/controllers/mlListingController.ts(192,57): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../services/mlPriceService.js'?
20:50:49.536 server/src/controllers/mlListingController.ts(239,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:50:49.536 server/src/controllers/mlListingController.ts(354,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:50:49.536 
20:50:49.747 server/src/controllers/mlMetricsController.ts(18,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:50:49.747 server/src/controllers/mlMetricsController.ts(88,47): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean '../config/supabase.js'?
20:50:49.747 
20:50:50.102 server/src/services/mlPriceService.ts(439,55): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean './mlListingService.js'?
20:50:50.102 
20:50:50.704 server/src/services/mlListingService.ts(538,57): error TS2835: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Did you mean './mlPriceService.js'?
20:50:50.704 
20:50:53.634 Build Completed in /vercel/output [31s]
20:50:53.924 Deploying outputs...


## logs

21:05:47.370 Running build in Washington, D.C., USA (East) – iad1
21:05:47.370 Build machine configuration: 2 cores, 8 GB
21:05:47.478 Cloning github.com/mercado-mind/painel (Branch: homologacao, Commit: f0f2dfa)
21:05:49.033 Cloning completed: 1.555s
21:05:49.148 Restored build cache from previous deployment (B3DDiCsctnHMVXVFNj36yF97rM8E)
21:05:49.438 Running "vercel build"
21:05:50.052 Vercel CLI 50.32.4
21:05:50.841 Installing dependencies...
21:06:00.087 
21:06:00.089 up to date in 9s
21:06:00.090 
21:06:00.091 108 packages are looking for funding
21:06:00.091   run `npm fund` for details
21:06:00.127 Running "npm run build"
21:06:00.226 
21:06:00.226 > vite_react_shadcn_ts@0.0.0 build
21:06:00.227 > vite build
21:06:00.227 
21:06:00.604 [36mvite v5.4.19 [32mbuilding for production...[36m[39m
21:06:00.659 transforming...
21:06:00.962 Browserslist: browsers data (caniuse-lite) is 9 months old. Please run:
21:06:00.962   npx update-browserslist-db@latest
21:06:00.963   Why you should do it regularly: https://github.com/browserslist/update-db#readme
21:06:11.779 [32m✓[39m 3567 modules transformed.
21:06:12.412 rendering chunks...
21:06:13.091 [1m[33m[plugin:vite:reporter][39m[22m [33m[plugin vite:reporter] 
21:06:13.092 (!) /vercel/path0/src/lib/api.ts is dynamically imported by /vercel/path0/src/components/BulkPricingUpload.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/CreateGeneralTaskDialog.tsx, /vercel/path0/src/components/CreateMarketResearchDialog.tsx, /vercel/path0/src/components/CreateTaskDialog.tsx, /vercel/path0/src/components/MarketResearchDetails.tsx, /vercel/path0/src/components/MarketResearchTab.tsx, /vercel/path0/src/hooks/useDashboardCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/hooks/useListingsCache.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/AdminLogs.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/Dashboard.tsx, /vercel/path0/src/pages/PlanEditor.tsx but also statically imported by /vercel/path0/src/components/AnunciosPromocoes.tsx, /vercel/path0/src/components/Clientes.tsx, /vercel/path0/src/components/CreateClientDialog.tsx, /vercel/path0/src/components/GlobalAnnouncements.tsx, /vercel/path0/src/components/PlanReportDialog.tsx, /vercel/path0/src/hooks/useMLAccounts.tsx, /vercel/path0/src/hooks/useMe.tsx, /vercel/path0/src/hooks/useMetricsCache.tsx, /vercel/path0/src/hooks/usePricingCache.tsx, /vercel/path0/src/hooks/useQualityCache.tsx, /vercel/path0/src/hooks/useRobotAlertsCache.tsx, /vercel/path0/src/hooks/useScoresCache.tsx, /vercel/path0/src/hooks/useSyncStatus.tsx, /vercel/path0/src/pages/Admin.tsx, /vercel/path0/src/pages/AdminAnnouncements.tsx, /vercel/path0/src/pages/AdminDashboard.tsx, /vercel/path0/src/pages/Checkout.tsx, /vercel/path0/src/pages/ClientePricing.tsx, /vercel/path0/src/pages/Index.tsx, /vercel/path0/src/pages/Log.tsx, /vercel/path0/src/pages/PlanEditor.tsx, /vercel/path0/src/pages/PlanStructure.tsx, /vercel/path0/src/pages/PlanosAcao.tsx, /vercel/path0/src/pages/Settings.tsx, /vercel/path0/src/pages/TemplateEditor.tsx, /vercel/path0/src/pages/Templates.tsx, /vercel/path0/src/services/metricsService.ts, dynamic import will not move module into another chunk.
21:06:13.092 [39m
21:06:13.166 computing gzip size...
21:06:13.259 [2mdist/[22m[32mindex.html                 [39m[1m[2m    1.37 kB[22m[1m[22m[2m │ gzip:   0.54 kB[22m
21:06:13.260 [2mdist/[22m[2massets/[22m[35mindex-CZuvEoN2.css  [39m[1m[2m  102.12 kB[22m[1m[22m[2m │ gzip:  16.94 kB[22m
21:06:13.260 [2mdist/[22m[2massets/[22m[36mutils-BeKxgCCE.js   [39m[1m[2m   20.63 kB[22m[1m[22m[2m │ gzip:   5.81 kB[22m
21:06:13.261 [2mdist/[22m[2massets/[22m[36mui-BwZe6MCr.js      [39m[1m[2m  102.15 kB[22m[1m[22m[2m │ gzip:  30.92 kB[22m
21:06:13.261 [2mdist/[22m[2massets/[22m[36mvendor-vakWOJff.js  [39m[1m[2m  346.55 kB[22m[1m[22m[2m │ gzip: 108.10 kB[22m
21:06:13.264 [2mdist/[22m[2massets/[22m[36mindex-D0A1Ksli.js   [39m[1m[33m1,986.96 kB[39m[22m[2m │ gzip: 482.20 kB[22m
21:06:13.264 [32m✓ built in 12.60s[39m
21:06:13.264 [33m
21:06:13.265 (!) Some chunks are larger than 1000 kB after minification. Consider:
21:06:13.265 - Using dynamic import() to code-split the application
21:06:13.265 - Use build.rollupOptions.output.manualChunks to improve chunking: https://rollupjs.org/configuration-options/#output-manualchunks
21:06:13.265 - Adjust chunk size limit for this warning via build.chunkSizeWarningLimit.[39m
21:06:13.563 Using TypeScript 5.8.3 (local user-provided)
21:06:22.861 Using TypeScript 5.8.3 (local user-provided)
21:06:22.968 Build Completed in /vercel/output [32s]
21:06:23.310 Deploying outputs...
21:06:24.219 Warning: Provided `memory` setting in `vercel.json` is ignored on Active CPU billing. You can safely remove this setting from your configuration. Learn more: https://vercel.com/docs/fluid-compute/pricing