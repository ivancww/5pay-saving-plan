# 中文分頁及 Admin 同步
現行旅程以「旅程呈現」為準，頁序及文字可在 Platform Admin 的旅程呈現編輯。切換記錄或分區會保留修改，儲存時只發布有變更的資料域。固定按鈕、計算規則及內置圖片檔案仍由程式控制。圖片路徑僅支援內置資源。

## 部署及改名
1. 備份正式 AVA-5pay-saving 試算表及現有 GAS 原始碼。
2. 將本分支 gas/Code.gs 及其餘現有 GAS 檔案同步到原有 Apps Script 專案，保留 Script Properties。更新現有 Web App deployment 為新版本，保留原有 URL。
3. 在該 GAS 編輯器手動執行 renameSavingSheetsToChinese。此函式只可由編輯器執行，原地改名以保留 sheet ID。遇同名或缺頁會停止；重跑會跳過已改名分頁。
4. 確認八個英文分頁已改名，測試 content、bootstrap、returns 及 market_history，並從 Platform Admin 修改一項旅程文字，儲存後確認 Sheet 讀回及 App 更新。
5. 如需回復，先恢復分頁名稱及 GAS 備份版本。舊版 GAS 不支援中文名稱，勿在部署新版本之前改名。

| 原名 | 中文名 |
| --- | --- |
| Saving_Flow | 銷售流程 |
| Saving_Page_Content | 頁面內容 |
| Saving_Routing | 流程路由 |
| Saving_Current_Methods | 現有理財方法 |
| Saving_Withdrawal_Strategies | 領取安排 |
| Saving_Customer_View | 客戶總結 |
| Saving_System | 系統設定 |
| Saving_Market_Monthly | 每月市場數據 |

旅程呈現、自動滾存及各年領取分頁名稱保持不變。## 本次執行紀錄

2026-12-17 已備份正式試算表及 GAS 主程式，將原 Web App 部署由 V29 更新至 V30，保留原 URL、執行身分及存取設定。已在編輯器執行 renameSavingSheetsToChinese，八個分頁原地改名，sheet ID 保持不變。

改名後 content、bootstrap、returns、market_history 讀取成功，市場資料 960 筆。無 Admin proof 的正式寫入請求已被拒絕。AVA Studio 登入顯示「登入失敗。請檢查 Password 或 GAS 設定。」因此尚未完成已授權的正式寫入與讀回。需要 Owner 成功登入後，使用可還原的旅程文字修改驗證並還原。

App 及 Admin 前端仍在 Draft PR，未合併或部署。
