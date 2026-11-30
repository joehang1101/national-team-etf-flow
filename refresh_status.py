"""Publish a non-secret receipt for the exact Actions run requested by the page."""
import json
import os
from pathlib import Path

from runtime import now_bj, write_json


def build_receipt(payload, run_id):
    if not str(run_id).isdigit() or int(run_id) <= 0:
        raise ValueError('A positive GitHub Actions run ID is required')
    q=payload['quality']
    day=payload['data_asof']
    formatted=f'{day[:4]}-{day[4:6]}-{day[6:]}'
    message=f'采集和发布已完成，可计算数据日期为{formatted}，覆盖{q["latest_complete"]}/{q["target_count"]}。'
    if q['is_stale']:
        message+='尚未取得更新交易日的完整同步数据，日期可能保持不变。'
    return {'schema_version':1,'run_id':str(run_id),'completed_at':now_bj().isoformat(timespec='seconds'),
            'data_asof':day,'expected_date':q['expected_date'],'is_stale':q['is_stale'],
            'covered':q['latest_complete'],'expected':q['target_count'],
            'fingerprint':payload['fingerprint'],'message':message}


if __name__=='__main__':
    root=Path(__file__).resolve().parent
    payload=json.loads((root/'_etf_data.json').read_text(encoding='utf-8'))
    write_json(str(root/'data/refresh_status.json'),build_receipt(payload,os.environ['GITHUB_RUN_ID']))
