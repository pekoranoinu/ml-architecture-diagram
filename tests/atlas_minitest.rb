# Run: ruby tests/atlas_minitest.rb (PYTHON selects a Python with NumPy and Playwright).
require 'minitest/autorun'
require 'open3'
require 'json'
class AtlasMinitest < Minitest::Test
  def self.probe
    raise @probe_error if @probe_error
    @probe ||= begin
      out, err, status = Open3.capture3(ENV.fetch('PYTHON', 'python'), '-B', '-X', 'utf8', File.join(__dir__, 'atlas_probe.py'))
      unless status.success?
        @probe_error = "Offline browser probe failed: #{err}"
        warn @probe_error
        raise @probe_error
      end
      JSON.parse(out)
    end
  end
  def data = self.class.probe

  def test_spike_patch_matches_the_input_and_numerical_thresholds
    trace = data.fetch('spike')
    assert_equal ['X[0, 4, 4] = 2', 'W[0, 0, 1, 1] = -3'], trace['mapping']
    assert_equal ['-4 ≥ -4', '-4 < -1', '-4 < 2', '-4 < 5'], trace['comparisons']
    assert_equal 'Zero Padding（零填補）[0, -2, -2] = 0', trace['padding']
    assert_includes trace['shift'], '⌊-9 / 2^1⌋ = -5'
    assert_equal [0,1,1,2,2,3,3,4], trace['transfer']
    assert_equal %w[-4 1], trace['reference']
    assert_equal %w[0 0 0 0], trace['restored']
    assert_equal 'X[1, 0, 0]　→　Y[0, 0, 0]', trace['scalar_location']
  end

  def test_whole_map_stationary_schedules_and_detection_replay
    assert_equal({'os'=>36, 'ws'=>36, 'rs'=>4},data.fetch('stationary'))
  end

  def test_case_studies_preserve_the_result_and_comparison
    assert_equal [[9, -29], [9, -29]], data['case_studies']['scores']
    assert_equal [128, 160, 128], data['case_studies']['cache_bytes']
    assert_equal [[2,0,4],[-2,2,-2],[6,-5,3]], data['case_studies']['matrix']
  end

  def test_parallel_vector_schedules
    v=data.fetch('vectors')
    assert_equal [1,1,2,2,1,1,2], %w[conv_split conv_lanewise conv_output conv_spatial fc_split fc_lanewise fc_output].map { |k| v.fetch(k) }
    assert_equal 20,v['frames']
    assert v['tail']
    assert v['fits']
  end

  def test_whole_operator_frames
    walk=data.fetch('walk')
    assert_equal ['[0, 0]','[0, 1]','[1, 0]','[1, 1]'],walk['conv'].map { |s,_| s.delete_prefix('Output [y, x] = ') }
    assert_equal [10,13,5,17],walk['conv'].map { |_,s| s.split(' = ').last.to_i }
    assert_includes walk['slice'],'c = 1'
    assert_equal ['[10, 13]','[5, 17]','[12, 3]','[3, -6]'],walk['flatten'].map { |_,s| s.split(' = ').last }
    assert_equal ['[9, -29]'],walk['fc'].map { |_,s| s.split(' = ').last }
  end

  def test_scalar_mac_frames
    mac=data.fetch('mac')
    assert_equal 160,mac['frames']
    assert_equal [10,13,5,17,12,3,3,-6],mac['totals']['conv']
    assert_equal [9,-29],mac['totals']['fc']
    assert_equal '7 / 8',mac['previous']
    assert_equal '-29',mac['replayed']
    assert_equal '1 / 8',mac['reset']
    assert_equal [true,true,true],mac['fits']
    assert_equal [true,true,true],mac['invalid']
  end

  def test_renderer_and_navigation
    assert_empty data['errors']
    assert_operator data['operators'], :>=, 80
    assert data['mobile'].all?
  end
  def test_arrows_and_bounds
    assert_empty data['geometry']
    assert_empty data['zoom_clearance']
    assert_empty data['bounds']
    assert_empty data['panel_labels']
  end
  def test_concat_and_residual
    assert_equal '32 ch + 16 ch → 48 ch', data['concat']
    assert_equal 'Tpast T + 1 T + 1 T → Tpast+2 T', data['concat_time']
    %w[up2 up2 enc2 enc2].zip([0,31,0,15],data['boundaries']).each do |name,local,formula|
      assert_includes formula, "##{name}[0, #{local}, h, w]"
    end
    assert_match(/Residual Add.*殘差/,data['residual'][0])
    assert_equal '16 D ⊕ 16 D → 16 D', data['residual'][1]
  end
  def test_branch_sizes_proportions_and_fonts
    shares=data.fetch('shares')
    assert_equal ['32 ch · 66.7%','16 ch · 33.3%'],shares['lanes']
    assert_equal ['48 ch'],shares['output']
    assert_equal shares['lanes'],shares['amounts']
    assert_equal ['C 0–31','C 32–47'],shares['ranges']
    assert_equal 2,shares['widths'].length
    [2.0/3,1.0/3].zip(shares['widths']).each { |expected,actual| assert_in_delta expected,actual,0.001 }
    assert_equal ['32','true'],shares['picked']
    assert_equal [['16 D','16 D'],0,['16 D']],shares['residual']
    assert_equal [['2 T · 50%','1 T · 25%','1 T · 25%'],'4 T',3,true],shares['time']
    assert_equal [['Tpast T','1 T','1 T'],'Tpast+2 T',0,true],shares['symbolic']
    assert shares['fits'].all?
    assert_equal ['Arial']*7,shares['fonts']
  end
  def test_bilingual_type
    text, gloss, primary = data['gloss']
    assert_match(/（.*）/,text)
    assert_operator gloss, :<, primary
  end
  def test_llm_prefill_decode
    assert_equal ['attention-probability', 48, 'Attention Probability（注意力機率） · Head 3'], data['gqa_scene']
    assert data['decoder_shapes']
    assert_operator data['attention_error'], :<, 1e-7
    assert_equal 6, data['blocked_attention_cells']
    assert_includes data['head_report'],'Q head 3 → KV head 1'
    data['decode_errors'].each { |error| assert_operator error, :<, 2e-5 }
    [128,160,192].zip(data['cache_reports']).each { |bytes,text| assert_includes text,"#{bytes} B" }
    assert_operator data['w4_error'], :<, 1e-7
  end
  def test_quantization_codes_scales_and_ui
    assert_equal ['quantization-error', 96], data['weight_scene']
    {'tensor8'=>[32,4],'channel8'=>[32,16],'affine8'=>[32,5],'group4'=>[16,32],'nf4'=>[16,32],
     'affine4'=>[16,36],'fp4'=>[16,32],'ternary'=>[8,4]}.each do |scheme, sizes|
      q=data['quant'].fetch(scheme)
      legend={'tensor8'=>'Per Tensor','channel8'=>'Per Channel','affine8'=>'UINT8 Affine','group4'=>'Group-wise','nf4'=>'Block-wise',
              'affine4'=>'UINT4 Affine','fp4'=>'FP4 E2M1','ternary'=>'Ternary AbsMean'}
      assert_includes q['scene_scheme'],legend.fetch(scheme)
      assert q['codes_match'],scheme
      assert_operator q['max_diff'], :<, 1e-7
      assert_operator q['mse_diff'], :<, 1e-9
      assert_in_delta q['mse'],q['displayed_mse'].to_f, q['mse']*0.0001
      assert_equal sizes,q['bytes']
      assert_includes q['index'],'Index [3, 7]'
    end
  end
  def test_formula_and_chart_values
    assert_equal 'rgb(5, 5, 5)',data['paper']
    data['quant'].each do |scheme,q|
      assert q['hist_match'],scheme
      assert_operator q['rmse_error'], :<, 1e-7
      assert_includes q['substitution'],'W[3, 7]'
      assert_includes q['equation'],'ŵ'
      assert_equal 1,q['comparison']
    end
    assert_equal 'fp4',data['linked'][0]
    assert_includes data['linked'][1],'q = 5'
    assert_includes data['cache_substitution'],'192 B'
    assert_includes data['concat_substitution'],'#enc2[0, 0, h, w]'
    assert_includes data['gate'][0],'Z[:, 0:8]'
    assert_includes data['gate'][1],'0.8808'
    assert data['chart_fit'].all?
  end
  def test_new_quantizer_boundaries
    assert_equal [15,8,0,2,2,4,6,7], data['fp4_ties']
    assert data['zero_tests'].all?
    assert_equal 14, data['affine4_tail']
  end
  def test_signal_flow_and_navigation
    m=data.fetch('motion')
    assert m['reduced']
    assert_equal ['1','32'],m['branch'].first(2)
    assert_includes m['branch'].last,'#enc2[0, 0, h, w]'
    assert_equal ['0','0','1','2'],m['positions'].map(&:first)
    refute_equal m['positions'][0].last,m['positions'][1].last
    assert_operator m['slices'].first,:>,1
    assert_equal 0,m['slices'].last
    assert_equal 'decode2',m['next']
    assert_equal ['cat2',1,0.73,false,32,false],m['return']
    assert_equal '72',m['scrub']
    assert m['paused']
    assert_includes m['ended'],'Replay'
    assert_equal ['detail','cat2','cat2'],m['stage_focus']
    assert_equal ['detail',true],m['reenter']
    assert_equal [0,false],m['clock']
    assert_equal ['cat2',1,32,'H2'],m['wire']
    assert_equal '#b39cff',m['wire_color']
    assert m['shortcut']
    assert_equal [6,5,3],m['many'].first(3)
    assert_includes m['many'].last,'4–6 / 6'
    assert m['fits'].all?
  end

  def test_bounds_rounding_and_recorded_calibration
    assert_equal [-2,-2,0,0,2,2],data['rounds']
    assert_equal [19,21,255],data['stored_codes']
    assert_equal [3,2,3,2],data['odd_group']['blocks'].map { |b| b['count'] }
    assert_equal 0,data['odd_group']['blocks'][0]['scale']
    assert_equal 5,data['odd_group']['payload']
    assert data['invalid'].all?
  end
end
