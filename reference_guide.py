"""Explain the existing practice solutions without changing the executed code."""
import ast
from functools import lru_cache


# Usage examples use placeholders instead of repeating the question's solution.
FUNCTIONS = {
    "read_csv": ("pd.read_csv(파일명)", "CSV 파일을 표로 읽습니다.", "sep encoding usecols"),
    "read_json": ("pd.read_json(파일명)", "JSON 파일을 표로 읽습니다.", "convert_dates orient lines"),
    "merge": ("pd.merge(왼쪽표, 오른쪽표, on=키, how=방식)", "같은 키 값을 기준으로 두 표를 병합합니다.", "on how"),
    "concat": ("pd.concat([표1, 표2], axis=축, join=방식)", "행이나 열 방향으로 표를 이어 붙입니다.", "axis join"),
    "head": ("표.head(n)", "표의 처음 n행을 확인합니다.", "n"),
    "info": ("표.info()", "열별 자료형과 결측이 아닌 값의 개수를 출력합니다.", ""),
    "drop": ("표.drop(columns=[열이름])", "지정한 행이나 열을 삭제합니다.", "axis columns inplace"),
    "dropna": ("표.dropna(subset=[열이름])", "결측값이 있는 행이나 열을 삭제합니다.", "subset how axis"),
    "fillna": ("열.fillna(대체값)", "결측값을 지정한 값으로 채웁니다.", "value limit inplace"),
    "isnull": ("표.isnull()", "결측값인 위치를 True로 표시합니다.", ""),
    "isna": ("표.isna()", "결측값인 위치를 True로 표시합니다.", ""),
    "sum": ("표.sum(axis=축)", "값을 합산하고, 불리언에서는 True 개수를 셉니다.", "axis"),
    "copy": ("표.copy()", "원본과 별도로 작업할 표의 복사본을 만듭니다.", ""),
    "flatten": ("배열.flatten()", "다차원 배열을 1차원 복사본으로 펼칩니다.", ""),
    "astype": ("열.astype(자료형)", "값의 자료형을 지정한 형태로 변환합니다.", "dtype"),
    "get_dummies": ("pd.get_dummies(표, columns=[열이름])", "범주마다 해당 범주인지 나타내는 열을 만듭니다.", "columns drop_first dtype"),
    "map": ("열.map(값_대응표)", "각 값을 대응표나 함수의 결과로 바꿉니다.", ""),
    "replace": ("열.replace(기존값, 새값)", "지정한 기존값을 새 값으로 교체합니다.", ""),
    "to_datetime": ("pd.to_datetime(열, unit=단위)", "문자열이나 숫자를 날짜·시간으로 변환합니다.", "unit format errors"),
    "set_index": ("표.set_index(열이름)", "지정한 열을 행의 인덱스로 사용합니다.", "inplace"),
    "groupby": ("표.groupby(기준열)", "같은 값을 가진 행을 묶어 그룹별 집계를 준비합니다.", ""),
    "value_counts": ("열.value_counts()", "각 값이 등장한 횟수를 셉니다.", "normalize dropna"),
    "corr": ("표.corr()", "수치 열 사이의 상관계수를 계산합니다.", "method"),
    "mean": ("열.mean()", "값의 평균을 구합니다.", ""),
    "median": ("열.median()", "값의 중앙값을 구합니다.", ""),
    "mode": ("열.mode()", "가장 자주 등장한 값을 구합니다. 동률이면 여러 값이 나올 수 있습니다.", ""),
    "tolist": ("배열.tolist()", "값을 파이썬 리스트로 변환합니다.", ""),
    "total_seconds": ("시간차.dt.total_seconds()", "시간 차이를 초 단위로 바꿉니다.", ""),
    "array": ("np.array(값목록)", "값 목록을 NumPy 배열로 만듭니다.", "dtype"),
    "sqrt": ("np.sqrt(값)", "제곱근을 구합니다.", ""),
    "log1p": ("np.log1p(값)", "각 값에 1을 더한 뒤 자연로그를 구합니다.", ""),
    "train_test_split": ("train_test_split(X, y, test_size=비율, random_state=시드)", "입력 X와 정답 y를 같은 순서로 학습용과 검증용에 나눕니다.", "test_size random_state stratify"),
    "StandardScaler": ("StandardScaler().fit_transform(X_train)", "학습 데이터의 평균과 표준편차를 기준으로 표준화합니다.", "with_mean with_std"),
    "RobustScaler": ("RobustScaler().fit_transform(X_train)", "중앙값과 분위수 범위를 기준으로 스케일을 조정합니다.", "quantile_range"),
    "MinMaxScaler": ("MinMaxScaler().fit_transform(X_train)", "학습 데이터의 최솟값과 최댓값을 기준으로 범위를 조정합니다.", "feature_range"),
    "fit_transform": ("변환기.fit_transform(X_train)", "주어진 데이터로 변환 기준을 학습하고 같은 데이터를 변환합니다.", ""),
    "transform": ("변환기.transform(X_valid)", "이미 학습한 기준을 새 데이터에 적용합니다.", ""),
    "fit_predict": ("군집모델.fit_predict(X)", "데이터로 군집을 학습하고 각 행의 군집 번호를 반환합니다.", ""),
    "LabelEncoder": ("LabelEncoder().fit_transform(범주)", "범주값을 정수 번호로 변환합니다.", ""),
    "PCA": ("PCA(n_components=성분수).fit_transform(X)", "분산을 많이 설명하는 방향으로 데이터를 투영해 차원을 줄입니다.", "n_components"),
    "KMeans": ("KMeans(n_clusters=군집수).fit_predict(X)", "가까운 중심점을 기준으로 군집을 찾습니다.", "n_clusters n_init random_state"),
    "DBSCAN": ("DBSCAN(eps=거리, min_samples=개수).fit_predict(X)", "밀도가 높은 구역을 그룹으로 찾고 잡음에는 -1을 부여합니다.", "eps min_samples"),
    "AgglomerativeClustering": ("AgglomerativeClustering(n_clusters=군집수).fit_predict(X)", "가까운 그룹부터 단계적으로 병합합니다.", "n_clusters"),
    "LinearRegression": ("LinearRegression().fit(X_train, y_train)", "입력과 정답 사이의 선형 관계를 학습합니다.", ""),
    "Ridge": ("Ridge(alpha=강도).fit(X_train, y_train)", "계수 제곱합에 벌점을 주는 선형회귀를 학습합니다.", "alpha random_state"),
    "Lasso": ("Lasso(alpha=강도).fit(X_train, y_train)", "계수 절댓값 합에 벌점을 주는 선형회귀를 학습합니다.", "alpha random_state"),
    "ElasticNet": ("ElasticNet(alpha=강도, l1_ratio=비중).fit(X_train, y_train)", "L1과 L2 규제를 함께 적용하는 선형회귀입니다.", "alpha l1_ratio random_state"),
    "LogisticRegression": ("LogisticRegression(C=값).fit(X_train, y_train)", "범주에 속할 확률을 바탕으로 분류 모델을 학습합니다.", "C penalty solver random_state"),
    "DecisionTreeRegressor": ("DecisionTreeRegressor(max_depth=깊이).fit(X_train, y_train)", "조건으로 데이터를 나누는 트리로 수치를 예측합니다.", "max_depth min_samples_leaf random_state"),
    "DecisionTreeClassifier": ("DecisionTreeClassifier(max_depth=깊이).fit(X_train, y_train)", "조건으로 데이터를 나누는 트리로 범주를 예측합니다.", "max_depth min_samples_leaf random_state"),
    "RandomForestRegressor": ("RandomForestRegressor(n_estimators=개수).fit(X_train, y_train)", "여러 트리의 수치 예측을 평균냅니다.", "n_estimators max_depth random_state"),
    "GradientBoostingRegressor": ("GradientBoostingRegressor().fit(X_train, y_train)", "앞선 모델의 수치 예측 오차를 다음 트리로 보완합니다.", "learning_rate n_estimators max_depth random_state"),
    "GradientBoostingClassifier": ("GradientBoostingClassifier().fit(X_train, y_train)", "트리를 순서대로 더해 분류 성능을 개선합니다.", "learning_rate n_estimators max_depth random_state"),
    "XGBRegressor": ("XGBRegressor().fit(X_train, y_train)", "XGBoost의 부스팅 트리로 수치를 예측합니다.", "learning_rate n_estimators max_depth random_state"),
    "SVR": ("SVR(kernel=종류, C=값).fit(X_train, y_train)", "서포트 벡터 방식으로 연속값을 예측합니다.", "kernel C gamma"),
    "SVC": ("SVC(kernel=종류, C=값).fit(X_train, y_train)", "서포트 벡터로 범주를 나누는 경계를 학습합니다.", "kernel C gamma probability random_state"),
    "KNeighborsRegressor": ("KNeighborsRegressor(n_neighbors=개수).fit(X_train, y_train)", "가까운 이웃의 정답값으로 수치를 예측합니다.", "n_neighbors"),
    "BaggingClassifier": ("BaggingClassifier(estimator=기본모델, n_estimators=개수)", "서로 다른 표본으로 학습한 모델의 결과를 합쳐 분류합니다.", "estimator n_estimators random_state"),
    "VotingClassifier": ("VotingClassifier(estimators=모델목록, voting=방식)", "여러 분류 모델의 투표로 최종 범주를 선택합니다.", "estimators voting"),
    "Sequential": ("Sequential([층1, 층2, 출력층])", "지정한 순서대로 층을 쌓아 모델을 만듭니다.", ""),
    "Dense": ("Dense(유닛수, activation=활성화함수)", "이전 층의 모든 출력과 연결되는 층을 만듭니다.", "units activation input_shape"),
    "Dropout": ("Dropout(rate=비율)", "학습 중 일부 입력을 무작위로 꺼 과적합을 줄입니다.", "rate"),
    "BatchNormalization": ("BatchNormalization()", "배치의 통계를 사용해 층 입력의 스케일을 안정화합니다.", ""),
    "compile": ("model.compile(optimizer=최적화, loss=손실, metrics=[지표])", "신경망 학습에 사용할 최적화 방식과 손실 및 평가지표를 지정합니다.", "optimizer loss metrics"),
    "fit": ("model.fit(X_train, y_train)", "입력과 정답을 사용해 모델을 학습합니다.", ""),
    "predict": ("model.predict(X_valid)", "학습한 모델로 새 데이터의 결과를 예측합니다.", ""),
    "EarlyStopping": ("EarlyStopping(monitor=지표, patience=횟수)", "지표가 개선되지 않으면 신경망 학습을 일찍 멈춥니다.", "monitor patience restore_best_weights"),
    "ModelCheckpoint": ("ModelCheckpoint(filepath=경로, monitor=지표)", "학습 중 모델이나 가중치를 파일에 저장합니다.", "filepath monitor save_best_only"),
    "ReduceLROnPlateau": ("ReduceLROnPlateau(monitor=지표, factor=비율)", "지표 개선이 멈추면 학습률을 낮춥니다.", "monitor factor patience min_lr verbose"),
    "Precision": ("Precision(name=이름)", "양성으로 예측한 것 중 실제 양성 비율을 집계하는 지표를 만듭니다.", "name"),
    "Recall": ("Recall(name=이름)", "실제 양성 중 올바르게 찾은 비율을 집계하는 지표를 만듭니다.", "name"),
    "set_seed": ("tf.random.set_seed(시드)", "TensorFlow 난수 시드를 설정해 재현성을 높입니다.", ""),
    "mean_absolute_error": ("mean_absolute_error(y_true, y_pred)", "실제값과 예측값 차이의 절댓값 평균을 구합니다.", ""),
    "mean_squared_error": ("mean_squared_error(y_true, y_pred)", "실제값과 예측값 차이의 제곱 평균을 구합니다.", ""),
    "r2_score": ("r2_score(y_true, y_pred)", "실제값 변동을 예측이 설명하는 정도를 계산합니다. 음수도 가능합니다.", ""),
    "accuracy_score": ("accuracy_score(y_true, y_pred)", "전체 예측 중 맞힌 비율을 구합니다.", ""),
    "f1_score": ("f1_score(y_true, y_pred)", "정밀도와 재현율의 조화평균을 구합니다.", "average"),
    "confusion_matrix": ("confusion_matrix(y_true, y_pred)", "실제 범주와 예측 범주의 조합별 개수를 표로 만듭니다.", ""),
    "classification_report": ("classification_report(y_true, y_pred, target_names=범주이름)", "범주별 정밀도, 재현율, F1 및 표본 수를 출력할 요약을 만듭니다.", "target_names"),
    "countplot": ("sns.countplot(data=표, x=열이름, order=순서)", "범주별 데이터 개수를 막대로 표시합니다.", "data x order"),
    "histplot": ("sns.histplot(수치열, kde=True)", "수치가 어느 범위에 많이 있는지 히스토그램으로 표시합니다.", "kde bins"),
    "jointplot": ("sns.jointplot(data=표, x=열1, y=열2)", "두 변수의 관계와 각각의 분포를 함께 그립니다.", "data x y"),
    "scatterplot": ("sns.scatterplot(data=표, x=열1, y=열2, hue=집단열)", "두 수치 변수의 관계를 점으로 그립니다.", "data x y hue alpha palette legend"),
    "pairplot": ("sns.pairplot(표)", "여러 변수의 분포와 두 변수씩의 관계를 한 화면에 그립니다.", ""),
    "heatmap": ("sns.heatmap(행렬, annot=True, fmt=형식)", "행렬의 크기를 색상으로 표시합니다.", "annot fmt cmap cbar xticklabels yticklabels"),
    "figure": ("plt.figure(figsize=(너비, 높이))", "새 그림 영역을 만듭니다.", "figsize"),
    "subplot": ("plt.subplot(행수, 열수, 위치)", "그림을 여러 칸으로 나눠 그릴 위치를 고릅니다.", ""),
    "plot": ("plt.plot(값목록, label=이름)", "값들을 선으로 연결해 변화를 표시합니다.", "label"),
    "title": ("plt.title(제목)", "현재 그래프에 제목을 붙입니다.", ""),
    "suptitle": ("plt.suptitle(전체제목)", "그림 전체에 공통 제목을 붙입니다.", "y"),
    "xlabel": ("plt.xlabel(이름)", "가로축 이름을 붙입니다.", ""),
    "ylabel": ("plt.ylabel(이름)", "세로축 이름을 붙입니다.", ""),
    "xticks": ("plt.xticks(rotation=각도)", "가로축 눈금 표시 방식을 바꿉니다.", "rotation"),
    "legend": ("plt.legend()", "그래프의 선이나 그룹 이름을 범례로 표시합니다.", ""),
    "grid": ("plt.grid(True)", "축 눈금에 맞춰 격자선을 표시합니다.", ""),
    "tight_layout": ("plt.tight_layout()", "그래프 제목이나 축 글자가 겹치지 않게 여백을 조정합니다.", ""),
    "show": ("plt.show()", "완성한 그래프를 화면에 표시합니다.", ""),
    "print": ("print(값)", "값이나 문자열을 실행 결과에 출력합니다.", ""),
    "len": ("len(값목록)", "항목 개수를 셉니다.", ""),
    "round": ("round(숫자, 자릿수)", "숫자를 지정한 소수 자릿수로 반올림합니다.", ""),
    "min": ("min(값목록, key=비교기준)", "가장 작은 값이나 비교 기준이 가장 작은 항목을 찾습니다.", "key"),
    "max": ("max(값목록, key=비교기준)", "가장 큰 값이나 비교 기준이 가장 큰 항목을 찾습니다.", "key"),
    "range": ("range(시작, 끝)", "시작부터 끝 직전까지 정수 범위를 만듭니다.", ""),
    "int": ("int(값)", "값을 정수로 변환합니다.", ""),
}

OPTIONS = {
    "sep": "CSV에서 열을 나누는 문자입니다.", "encoding": "파일의 문자 인코딩입니다.",
    "usecols": "읽을 열을 고릅니다.", "convert_dates": "날짜 열 자동 변환 여부나 변환할 열을 지정합니다.",
    "orient": "JSON에서 행과 열을 표현한 방식을 지정합니다.", "lines": "한 줄에 JSON 객체 하나가 있는 파일을 읽습니다.",
    "on": "양쪽 표에서 맞춰 볼 키 열입니다.", "how": "inner는 공통 키, left는 왼쪽 키, outer는 양쪽 모든 키를 남깁니다.",
    "axis": "0은 행 축, 1은 열 축입니다.", "join": "다른 축의 인덱스를 맞출 때 inner는 교집합, outer는 합집합을 사용합니다.",
    "n": "처음부터 확인할 행의 수입니다.", "columns": "처리할 열 이름 목록입니다.",
    "inplace": "True면 반환값을 받는 대신 대상 객체를 직접 바꿉니다.", "subset": "결측 여부를 확인할 열을 제한합니다.",
    "value": "결측값을 채울 값입니다.", "limit": "채울 결측값의 최대 개수를 제한합니다.", "dtype": "결과의 자료형을 지정합니다.",
    "drop_first": "True면 범주당 첫 번째 표시 열을 생략합니다.", "unit": "숫자 날짜 값의 단위입니다. 예를 들어 s는 초, ms는 밀리초입니다.",
    "format": "입력 날짜 문자열의 형식을 지정합니다.", "errors": "coerce를 쓰면 해석하지 못한 값을 NaT로 변환합니다.",
    "normalize": "True면 개수 대신 비율을 반환합니다.", "dropna": "False면 결측값도 집계에 포함합니다.",
    "method": "pearson, spearman 등 상관계수 계산 방법입니다.",
    "test_size": "소수는 검증용 비율, 정수는 검증용 행의 개수입니다.",
    "random_state": "난수 사용을 재현할 수 있도록 고정하는 정수입니다.", "stratify": "입력한 범주 비율을 분할 전후에 비슷하게 유지합니다.",
    "with_mean": "True면 각 특성에서 학습 데이터의 평균을 뺍니다.", "with_std": "True면 각 특성을 학습 데이터의 표준편차로 나눕니다.",
    "quantile_range": "스케일 계산에 사용할 아래·위 분위수입니다.", "feature_range": "변환할 값의 목표 범위입니다.",
    "n_components": "남길 주성분 개수입니다. 비율을 받는 설정에서는 설명분산의 기준으로 사용합니다.",
    "n_clusters": "만들 군집의 수입니다.", "n_init": "서로 다른 초기 중심점으로 시작하는 횟수입니다.",
    "eps": "이웃으로 볼 최대 거리입니다.", "min_samples": "핵심점 주변에 필요한 최소 표본 수이며 자기 자신도 포함합니다.",
    "alpha": "규제의 강도입니다. 값이 클수록 계수에 더 큰 벌점을 줍니다.", "l1_ratio": "L1 규제의 비중입니다. 1이면 L1, 0이면 L2입니다.",
    "C": "규제 강도의 역수입니다. 값이 작을수록 규제가 강합니다.", "penalty": "적용할 규제의 종류입니다.",
    "solver": "모델 계수를 찾는 계산 알고리즘입니다.", "max_depth": "트리가 나뉠 수 있는 최대 깊이입니다.",
    "min_samples_leaf": "트리의 끝 노드에 필요한 최소 표본 수입니다.", "n_estimators": "앙상블에 사용할 트리나 모델의 개수입니다.",
    "learning_rate": "부스팅 단계마다 새 모델이 더하는 효과의 크기입니다.",
    "kernel": "입력 사이의 관계를 계산하는 커널 종류입니다. rbf는 비선형 경계를 학습하는 데 쓰입니다.",
    "gamma": "rbf 등의 커널에서 한 표본의 영향이 퍼지는 범위를 조절합니다.",
    "probability": "True면 학습 후 predict_proba로 범주별 확률을 얻을 수 있습니다.",
    "n_neighbors": "예측에 참조할 가까운 이웃의 수입니다.", "estimator": "반복해서 학습시킬 기본 모델입니다.",
    "estimators": "(이름, 모델) 쌍의 목록입니다.", "voting": "hard는 예측 범주의 다수결, soft는 범주별 예측 확률의 평균을 사용합니다.",
    "units": "Dense 층의 출력 차원입니다.", "activation": "층의 출력에 적용할 활성화 함수입니다.",
    "input_shape": "배치 차원을 제외한 입력 한 건의 모양입니다.", "rate": "학습 중 제거할 입력의 비율입니다.",
    "optimizer": "손실을 줄이기 위해 가중치를 업데이트하는 방식입니다.", "loss": "모델이 학습에서 최소화할 오차입니다.",
    "metrics": "학습 중 함께 확인할 평가지표 목록입니다.", "epochs": "전체 학습 데이터에 대한 최대 반복 횟수입니다.",
    "batch_size": "가중치를 한 번 갱신할 때 사용하는 샘플 수입니다.", "callbacks": "학습 도중 실행할 콜백 목록입니다.",
    "validation_data": "학습 중 성능을 확인할 검증 입력과 정답의 쌍입니다.", "verbose": "진행 상황 출력 수준입니다.",
    "monitor": "콜백이 추적할 지표 이름입니다. val_가 붙으면 검증 지표입니다.",
    "patience": "지표가 개선되지 않아도 기다릴 에포크 수입니다.", "restore_best_weights": "True면 중단 후 가장 좋았던 가중치를 복원합니다.",
    "filepath": "모델을 저장할 파일 경로입니다.", "save_best_only": "True면 지표가 이전보다 좋아졌을 때만 저장합니다.",
    "factor": "개선이 멈췄을 때 기존 학습률에 곱할 값입니다.", "min_lr": "낮출 수 있는 학습률의 하한입니다.",
    "name": "학습 로그와 결과에 표시할 지표 이름입니다.", "average": "여러 범주의 F1을 합치는 방법입니다. macro는 범주에 같은 비중을 줍니다.",
    "target_names": "출력할 범주 이름 목록입니다. 실제 범주 순서와 맞춥니다.",
    "data": "그래프에 사용할 데이터프레임입니다.", "x": "가로축에 표시할 값이나 열입니다.", "y": "세로축에 표시할 값이나 열입니다.",
    "order": "범주를 표시할 순서입니다.", "hue": "점이나 막대를 색으로 구분할 변수입니다.", "palette": "그룹 색상을 정하는 색상표입니다.",
    "legend": "그룹 범례를 표시할지 지정합니다.", "kde": "True면 히스토그램 위에 밀도 추정 곡선을 그립니다.", "bins": "값을 나눌 구간 수나 경계입니다.",
    "annot": "True면 각 칸에 값을 표시합니다.", "fmt": "칸에 적는 숫자의 표시 형식입니다. d는 정수, .2f는 소수 둘째 자리까지 표시합니다.",
    "cmap": "작은 값부터 큰 값을 표현할 색상표입니다.", "cbar": "색상과 값의 대응을 보여 주는 막대를 표시할지 지정합니다.",
    "xticklabels": "가로축 칸 이름을 지정합니다.", "yticklabels": "세로축 칸 이름을 지정합니다.",
    "figsize": "그림의 너비와 높이를 인치 단위로 지정합니다.", "label": "범례에 표시할 이름입니다.",
    "rotation": "눈금 글자를 돌릴 각도입니다.", "key": "항목에 적용해 비교할 값을 만드는 함수입니다.",
}

OPTION_OVERRIDES = {
    ("dropna", "how"): "any는 결측이 하나라도 있으면, all은 모두 결측이면 삭제합니다.",
    ("scatterplot", "alpha"): "점의 투명도를 0부터 1 사이에서 지정합니다.",
    ("suptitle", "y"): "그림 전체 제목의 세로 위치를 지정합니다.",
}
KERAS_FIT_OPTIONS = "epochs batch_size callbacks validation_data verbose"
SUPPORT_CALLS = {"print", "len", "round", "range", "int", "show", "title", "xlabel", "ylabel", "legend"}


def call_name(node):
    if isinstance(node.func, ast.Name):
        return node.func.id
    if isinstance(node.func, ast.Attribute):
        return node.func.attr
    return ""


def calls_in(node):
    return sorted(
        (child for child in ast.walk(node) if isinstance(child, ast.Call)),
        key=lambda child: (child.lineno, child.col_offset),
    )


def description(node):
    if isinstance(node, (ast.Import, ast.ImportFrom)):
        names = ", ".join(alias.asname or alias.name for alias in node.names)
        return f"이 아래에서 사용할 {names}을(를) 불러옵니다."
    if isinstance(node, ast.If):
        return f"{ast.unparse(node.test)} 조건을 확인합니다."
    if isinstance(node, ast.For):
        return f"{ast.unparse(node.iter)}의 항목을 하나씩 처리합니다."
    value = node.value
    names = [call_name(call) for call in calls_in(value)]
    if isinstance(node, ast.Expr) and names and names[0] == "print":
        if len(names) > 1 and names[1] in FUNCTIONS:
            return f"{names[1]}() 결과를 실행 화면에 출력합니다."
        return "괄호 안의 값이나 메시지를 실행 화면에 출력합니다."
    operation = next((name for name in names if name in FUNCTIONS and name not in SUPPORT_CALLS and name != "copy"), None)
    operation = operation or next((name for name in names if name in FUNCTIONS), None)
    if isinstance(node, ast.Assign):
        targets = ", ".join(ast.unparse(target) for target in node.targets)
        if isinstance(value, ast.Subscript) and isinstance(value.value, ast.Attribute) and value.value.attr == "shape":
            axis = value.slice.value if isinstance(value.slice, ast.Constant) else None
            if axis in (0, 1):
                count = "행" if axis == 0 else "열"
                table = value.value.value
                filtered = isinstance(table, ast.Subscript) and isinstance(table.slice, (ast.Compare, ast.BoolOp, ast.BinOp))
                subject = "조건을 만족하는" if filtered else "표의"
                return f"{subject} {count} 개수를 세어 {targets}에 저장합니다."
        if operation:
            purpose = FUNCTIONS[operation][1]
            return f"{purpose} 결과는 {targets}에 저장합니다."
        if isinstance(value, ast.Subscript) and isinstance(value.slice, (ast.Compare, ast.BinOp, ast.BoolOp)):
            return f"조건을 만족하는 행을 골라 {targets}에 저장합니다."
        if isinstance(value, ast.Subscript):
            return f"필요한 열이나 항목을 꺼내 {targets}에 저장합니다."
        if isinstance(value, (ast.Compare, ast.BinOp, ast.BoolOp, ast.UnaryOp)):
            return f"오른쪽 식을 계산해 {targets}에 저장합니다."
        return f"{targets}에 오른쪽 값을 저장합니다."
    return FUNCTIONS[operation][1] if operation else "이 식을 실행해 결과를 확인합니다."


@lru_cache(maxsize=512)
def explain_reference(code):
    tree = ast.parse(code)
    lines = code.splitlines(keepends=True)
    comments = {}
    for statement in ast.walk(tree):
        if isinstance(statement, ast.stmt):
            index = statement.lineno - 1
            indent = lines[index][:len(lines[index]) - len(lines[index].lstrip())]
            comments[index] = f"{indent}# {description(statement)}\n"
    annotated = "".join(comments.get(index, "") + line for index, line in enumerate(lines))

    keywords_by_name = {}
    for call in calls_in(tree):
        name = call_name(call)
        keywords_by_name.setdefault(name, {}).update(
            (item.arg, None) for item in call.keywords if item.arg
        )
    selected = [name for name in keywords_by_name if name in FUNCTIONS and name not in SUPPORT_CALLS]
    if not selected:
        selected = [name for name in keywords_by_name if name in FUNCTIONS]
    guide = []
    for name in selected:
        usage, purpose, defaults = FUNCTIONS[name]
        used = keywords_by_name[name]
        if name == "fit" and any(option in KERAS_FIT_OPTIONS.split() for option in used):
            usage = "model.fit(X_train, y_train, epochs=횟수, batch_size=개수)"
            defaults = KERAS_FIT_OPTIONS
        keys = dict.fromkeys((*used, *defaults.split()))
        guide.append({
            "name": f"{name}()",
            "usage": usage,
            "description": purpose,
            "options": [[key, OPTION_OVERRIDES.get((name, key), OPTIONS[key])] for key in keys],
        })
    return annotated, guide
