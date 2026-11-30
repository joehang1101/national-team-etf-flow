"""Owner-only refresh authorization and progress UI, shared by all report pages."""


TOKEN_URL=('https://github.com/settings/personal-access-tokens/new'
           '?name=ETF%20Flow%20Update&description=Start%20ETF%20data%20refresh%20only'
           '&target_name=joehang1101&expires_in=30&actions=write')


def refresh_dialog():
    return f'''<dialog id="refresh-dialog" class="refresh-dialog" aria-labelledby="refresh-title" aria-describedby="refresh-description"><div class="section-head"><h2 id="refresh-title">授权并更新数据</h2><button type="button" class="quiet-button" data-close-refresh aria-label="关闭更新窗口">关闭</button></div><p id="refresh-description">仅仓库所有者joehang1101可启动采集。首次使用创建一个本项目专用的GitHub授权令牌。</p>
<ol class="refresh-help"><li><a href="{TOKEN_URL}" target="_blank" rel="noopener noreferrer">打开GitHub创建更新授权</a>，确认Resource owner为joehang1101。</li><li>Repository access选择<strong>Only select repositories</strong>，仅选<strong>national-team-etf-flow</strong>。</li><li>确认Actions为<strong>Read and write</strong>，点击Generate token，复制令牌并填入下方。</li></ol>
<form id="refresh-form" method="dialog"><label for="refresh-token">本项目更新授权令牌</label><input id="refresh-token" type="password" autocomplete="off" spellcheck="false" autocapitalize="none" placeholder="粘贴GitHub刚生成的令牌" required><label class="refresh-remember"><input id="refresh-remember" type="checkbox">仅在当前标签页记住授权，关闭标签页后清除</label><p class="small muted">令牌只发送给GitHub API，不会写入公开网页、仓库或网址。未勾选时，重新加载后需再次授权。</p><div class="refresh-buttons"><button id="refresh-submit" type="submit" class="primary-button">授权并立即采集</button><button type="button" class="quiet-button" data-forget-refresh>清除授权</button></div></form>
<ol class="refresh-steps" aria-label="更新进度"><li data-refresh-step data-state="pending">等待运行</li><li data-refresh-step data-state="pending">采集与计算</li><li data-refresh-step data-state="pending">发布网页</li></ol><p id="refresh-dialog-status" role="status" aria-live="polite">通常需要几分钟。采集完成也可能没有新的完整交易日数据。</p><a id="refresh-task-link" href="https://github.com/joehang1101/national-team-etf-flow/actions" target="_blank" rel="noopener noreferrer" hidden>查看本次后台任务</a><p class="small muted">关闭窗口不会取消后台任务。完成后将自动加载发布结果。</p></dialog>'''
