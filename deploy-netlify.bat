@echo off
echo Netlify CLI is needed to deploy the Edge Function with the static site.
echo Open PowerShell in this folder and run: npx netlify-cli@latest deploy --prod
npx netlify-cli@latest deploy --prod
pause
