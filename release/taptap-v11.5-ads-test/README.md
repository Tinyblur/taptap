# R-405 广告测试包 / 联调入口（不发布、不替换线上）

- 平台广告能力：`taptap-cli game-service ad-config get` 实测 `status=active`，`selected_space_id=1065042`（竖屏），`ad_spaces=[1065044(横屏), 1065042(竖屏)]`，`screen_orientation=1`。
- 测试包：H5 包列表已有 `package_id=904131`（`original_file_name=taptap-v11.5-ads-test.zip`，883,223 B，`is_releasing=false`，`screen_orientation=1`）；来源为 R-405 实现分支 `Tinyblur/v11-ads @ 86c3bfd` 的测试包（研发报告）。
- 自测二维码：`taptap-self-test-qr-904131.png`（`taptap-cli test-qr-code --data '{"package_id":904131}'` 生成；仅供真机/PC TapTap 宿主联调）。
- 线上包体保持不动：v1.1 线上包 `package_id=893651`（is_releasing=true），v1 旧包 889402；本测试包**未提交审核、未发布、未替换线上包**。
- 待 owner/平台确认：正式广告位是否已为可投放位/是否需「正式广告位提审」、联调用测试广告位（`ad-config get` 仅暴露能力 active 与 space_id，未暴露广告位审核状态/测试位）；平台协议、聚合名单、隐私声明等 R6 资料需在平台后台索取交法务。
- 真机/PC 宿主联调仍需 owner 提供带 TapTap 客户端的设备或 PC 客户端；QA 可用 package_id 904131 生成自测码按 test-plan §12/§13 执行真机项。
