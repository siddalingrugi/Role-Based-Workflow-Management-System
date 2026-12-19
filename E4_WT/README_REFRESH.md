# Web application

From the project root, follow README.md for Windows setup and PROJECT_HANDOVER.md for the four existing accounts. Use npm ci inside E2_DBMS and E4_WT. From E4_WT run npm test for isolated tests, npm run check:local for read-only installation checks and npm start to serve the website. The existing staff accounts do not need bootstrapping.

The server uses the existing kaggle_auto_insurance_db tables. It does not install tables or load records at startup. Keep the local configuration outside the release ZIP. See VICMS-Report.md in the project root for verification scope.
