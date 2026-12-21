import { PaperDraft } from '../types/library';

export interface StarterGroupSeed {
  key: string;
  name: string;
  description: string;
}

export const STARTER_GROUPS: StarterGroupSeed[] = [
  {
    key: 'grp_ai_foundation',
    name: '深度學習與架構基礎',
    description: 'Transformer、殘差網路與基礎表徵學習核心文獻',
  },
  {
    key: 'grp_sci_bio',
    name: '計算科學與生醫應用',
    description: '蛋白質結構預測與跨領域科學計算期刊論文',
  },
  {
    key: 'grp_econ_cog',
    name: '決策行為與計量方法',
    description: '行為經濟學與實驗研究經典參考書目',
  },
];

export interface StarterPaperSeed {
  groupKeys: string[];
  draft: PaperDraft;
}

export const STARTER_PAPERS: StarterPaperSeed[] = [
  {
    groupKeys: ['grp_ai_foundation'],
    draft: {
      title: 'Attention Is All You Need',
      authors: [
        'Ashish Vaswani',
        'Noam Shazeer',
        'Niki Parmar',
        'Jakob Uszkoreit',
        'Llion Jones',
        'Aidan N. Gomez',
        'Lukasz Kaiser',
        'Illia Polosukhin',
      ],
      year: 2017,
      journal: 'Advances in Neural Information Processing Systems (NeurIPS)',
      volume: '30',
      issue: '',
      pages: '5998-6008',
      doi: '10.48550/arXiv.1706.03762',
      arxivId: '1706.03762',
      url: 'https://arxiv.org/abs/1706.03762',
      referenceType: 'conference',
      abstract:
        'The dominant sequence transduction models are based on complex recurrent or convolutional neural networks that include an encoder and a decoder. We propose a new simple network architecture, the Transformer, based solely on attention mechanisms, dispensing with recurrence and convolutions entirely.',
      tags: ['Transformer', 'Self-Attention', 'NLP', 'Sequence Modeling'],
      groupIds: [],
      status: 'read',
      starred: true,
      rating: 5,
      trashed: false,
      pdfFileName: '',
      pdfUrl: 'https://arxiv.org/pdf/1706.03762.pdf',
      citeKey: 'vaswani2017attention',
      notes: {
        researchQuestion: '如何在不依賴循環神經網路（RNN）或卷積（CNN）的情況下，高效建模長距離序列相依性並實現高度平行化訓練？',
        methodology: '提出 Scaled Dot-Product Attention 與 Multi-Head Attention，搭配 Positional Encoding 構成純注意力機制的 Encoder-Decoder 架構。',
        keyFindings: '在 WMT 2014 英德翻譯達 28.4 BLEU，訓練時間遠低於當時主流循環架構，奠定現代大型語言模型基礎。',
        personalNotes: '撰寫文獻回顧第 2.1 節必引文獻，特別注意第 3.2.2 節多頭注意力維度拆分的公式推導。',
      },
      excerpts: [
        {
          id: 'ex_vaswani_1',
          page: 'p. 2',
          quote: 'Self-attention, sometimes called intra-attention is an attention mechanism relating different positions of a single sequence in order to compute a representation of the sequence.',
          comment: '定義自注意力機制的簡潔原文句型，適合引言段參考。',
        },
      ],
      translation: {
        titleZh: '',
        abstractZh: '',
        fullTextZh: '',
      },
    },
  },
  {
    groupKeys: ['grp_sci_bio', 'grp_ai_foundation'],
    draft: {
      title: 'Highly accurate protein structure prediction with AlphaFold',
      authors: [
        'John Jumper',
        'Richard Evans',
        'Alexander Pritzel',
        'Tim Green',
        'Michael Figurnov',
        'Olaf Ronneberger',
        'Demis Hassabis',
      ],
      year: 2021,
      journal: 'Nature',
      volume: '596',
      issue: '7873',
      pages: '583-589',
      doi: '10.1038/s41586-021-03819-2',
      arxivId: '',
      url: 'https://doi.org/10.1038/s41586-021-03819-2',
      referenceType: 'journal',
      abstract:
        'Proteins are essential to life, and understanding their structure can facilitate a mechanistic understanding of their function. Here we provide the first computational method that can regularly predict protein structures with atomic accuracy even in cases in which no similar structure is known.',
      tags: ['Structural Biology', 'AlphaFold', 'Deep Learning', 'Nature'],
      groupIds: [],
      status: 'reading',
      starred: true,
      rating: 5,
      trashed: false,
      pdfFileName: '',
      pdfUrl: '',
      citeKey: 'jumper2021highly',
      notes: {
        researchQuestion: '如何僅從胺基酸序列以原子級精度預測未知蛋白質的三維空間折疊結構？',
        methodology: '結合 Evoformer 模組處理多重序列比對（MSA）與殘基對表徵，並透過 Invariant Point Attention（IPA）直接預測三維座標與幾何約束。',
        keyFindings: '在 CASP14 競賽中達成 92.4 GDT 中位數分數，顯著超越既有物理模擬與同源建模方法。',
        personalNotes: '可借鏡其幾何等變性設計與循環迭代精修（Recycling）策略。',
      },
      excerpts: [],
      translation: {
        titleZh: '',
        abstractZh: '',
        fullTextZh: '',
      },
    },
  },
  {
    groupKeys: ['grp_ai_foundation'],
    draft: {
      title: 'Deep Residual Learning for Image Recognition',
      authors: ['Kaiming He', 'Xiangyu Zhang', 'Shaoqing Ren', 'Jian Sun'],
      year: 2016,
      journal: 'Proceedings of the IEEE Conference on Computer Vision and Pattern Recognition (CVPR)',
      volume: '',
      issue: '',
      pages: '770-778',
      doi: '10.1109/CVPR.2016.90',
      arxivId: '1512.03385',
      url: 'https://doi.org/10.1109/CVPR.2016.90',
      referenceType: 'conference',
      abstract:
        'Deeper neural networks are more difficult to train. We present a residual learning framework to ease the training of networks that are substantially deeper than those used previously. We explicitly reformulate the layers as learning residual functions with reference to the layer inputs.',
      tags: ['ResNet', 'Computer Vision', 'Optimization'],
      groupIds: [],
      status: 'read',
      starred: false,
      rating: 4,
      trashed: false,
      pdfFileName: '',
      pdfUrl: 'https://arxiv.org/pdf/1512.03385.pdf',
      citeKey: 'he2016deep',
      notes: {
        researchQuestion: '為何加深神經網路反而導致訓練誤差上升（退化問題 Degradation Problem），而非單純過擬合？',
        methodology: '引入跨層恆等捷徑連線（Identity Shortcut Connection），使網路改為擬合殘差映射 F(x) = H(x) - x。',
        keyFindings: '成功訓練達 152 層深度之殘差網路，奪得 ILSVRC 2015 影像分類冠軍，錯誤率降至 3.57%。',
        personalNotes: '對比實驗章節可作為梯度流穩定性的基礎引用。',
      },
      excerpts: [],
      translation: {
        titleZh: '',
        abstractZh: '',
        fullTextZh: '',
      },
    },
  },
  {
    groupKeys: ['grp_ai_foundation'],
    draft: {
      title: 'Deep learning',
      authors: ['Yann LeCun', 'Yoshua Bengio', 'Geoffrey Hinton'],
      year: 2015,
      journal: 'Nature',
      volume: '521',
      issue: '7553',
      pages: '436-444',
      doi: '10.1038/nature14539',
      arxivId: '',
      url: 'https://doi.org/10.1038/nature14539',
      referenceType: 'journal',
      abstract:
        'Deep learning allows computational models that are composed of multiple processing layers to learn representations of data with multiple levels of abstraction. These methods have dramatically improved the state-of-the-art in speech recognition, visual object recognition, object detection and many other domains.',
      tags: ['Review', 'Representation Learning', 'Nature'],
      groupIds: [],
      status: 'read',
      starred: false,
      rating: 4,
      trashed: false,
      pdfFileName: '',
      pdfUrl: '',
      citeKey: 'lecun2015deep',
      notes: {
        researchQuestion: '深度表徵學習如何透過多層非線性轉換自動學習高階特徵，取代傳統手工特徵工程？',
        methodology: '系統性綜述反向傳播、卷積網路、循環網路與分散式表徵之理論與實務進展。',
        keyFindings: '歸納深度學習在語音、視覺與自然語言領域取得突破的共同機制。',
        personalNotes: '適合用於論文緒論段界定「表徵學習」概念。',
      },
      excerpts: [],
      translation: {
        titleZh: '',
        abstractZh: '',
        fullTextZh: '',
      },
    },
  },
  {
    groupKeys: ['grp_econ_cog'],
    draft: {
      title: 'Prospect Theory: An Analysis of Decision under Risk',
      authors: ['Daniel Kahneman', 'Amos Tversky'],
      year: 1979,
      journal: 'Econometrica',
      volume: '47',
      issue: '2',
      pages: '263-291',
      doi: '10.2307/1914185',
      arxivId: '',
      url: 'https://doi.org/10.2307/1914185',
      referenceType: 'journal',
      abstract:
        'This paper presents a critique of expected utility theory as a descriptive model of decision making under risk, and develops an alternative model, called prospect theory. Choices among risky prospects exhibit several pervasive effects that are inconsistent with the basic tenets of utility theory.',
      tags: ['Behavioral Economics', 'Decision Making', 'Risk'],
      groupIds: [],
      status: 'unread',
      starred: false,
      rating: 5,
      trashed: false,
      pdfFileName: '',
      pdfUrl: '',
      citeKey: 'kahneman1979prospect',
      notes: {
        researchQuestion: '為何真實人類在風險決策中經常系統性偏離古典期望效用理論（Expected Utility Theory）？',
        methodology: '透過一系列受控選擇實驗檢驗確定效應、反射效應與分離效應，建立 S 型價值函數與機率權重函數。',
        keyFindings: '人們對損失的敏感度顯著大於等額獲益（損失趨避 Loss Aversion），且決策高度依賴參考點。',
        personalNotes: '待精讀第 3 節機率權重函數之數學性質。',
      },
      excerpts: [],
      translation: {
        titleZh: '',
        abstractZh: '',
        fullTextZh: '',
      },
    },
  },
];
