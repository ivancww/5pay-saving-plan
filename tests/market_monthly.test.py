"""Exercise the offline importer in an isolated bundle; no network or market data."""
import csv
import importlib.util
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory

spec = importlib.util.spec_from_file_location('import_monthly', 'scripts/import-market-monthly.py')
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
with TemporaryDirectory() as work:
    root = Path(work)
    for name in ['money.js', 'market-monthly.js', 'scenario2-market-history.js']:
        shutil.copy(Path('src', name), root / name)
    module.TARGET = root / 'market-monthly.js'
    file = root / 'test.csv'
    def write(dates):
        with file.open('w') as stream:
            out = csv.writer(stream)
            out.writerow(['instrument_id','observation_date','unadjusted_close','basis','source_url','verified_at','rights_reference'])
            for index, day in enumerate(dates):
                out.writerow(['spy',day,100+index,'price_ex_dividends','https://example.invalid/test','2026-03-01','synthetic QA fixture'])
    write(['2026-01-30','2026-02-27'])
    module.import_monthly(file)
    subprocess.run(['node','--input-type=module','-e',"""
        import assert from 'node:assert/strict';
        import {normalizedMarketSeries,simulateMarketHistory} from './scenario2-market-history.js';
        assert.equal(normalizedMarketSeries('spy').dataThroughDate,'2026-02-27');
        assert.equal(normalizedMarketSeries('hsi').observations.length,10);
        const sim = (endYear) => simulateMarketHistory({seriesKey:'spy',principal:100,startYear:'2026-01-30',endYear});
        assert.equal(sim('2026-02-27').simulatedValue,101);
        assert.equal(sim('2026-02-26').available,false);
    """],cwd=root,check=True)
    before = module.TARGET.read_bytes()
    for dates in [['2026-02-26','2026-02-27'],['2026-01-30','2099-12-31']]:
        write(dates)
        try:
            module.import_monthly(file)
        except ValueError:
            pass
        else:
            raise AssertionError('Invalid data accepted')
        assert module.TARGET.read_bytes() == before
